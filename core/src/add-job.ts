import { and, eq, inArray, or } from "drizzle-orm";
import type { Database } from "./db/client";
import { jobSources, jobs } from "./db/schema";
import { ConflictError, InvalidError, isUniqueViolation } from "./errors";
import { requiredYears } from "./experience";
import { asUrl } from "./find-board";
import { adjustedPostedAt, initialEffectiveAt } from "./freshness";
import { type HttpClient, HttpError } from "./http";
import { type Logger, silentLogger } from "./logger";
import { annualUsd } from "./matching";
import { urlKey } from "./normalize";
import { DESCRIPTION_MAX } from "./poll/process";
import { indexCompanies, resolveCompany } from "./poll/resolve";
import { listCompanies } from "./repos/companies";
import { loadJobViews, repostKey, roleBase, setJobState } from "./repos/jobs";
import { getSettingsState } from "./repos/settings";
import { canonicalId } from "./sources/registry";
import type { Registry, SourceJob } from "./sources/types";

export interface AddJobInput {
  url: string;
  /** Typed in by hand, for a page jobvr couldn't read. */
  details?: { companyName: string; title: string; location?: string };
}

export interface AddJobOptions {
  database: Database;
  registry: Registry;
  http: HttpClient;
  now: Date;
  logger?: Logger;
  /** The request's deadline for reading the page. */
  signal?: AbortSignal;
}

export type AddJobResult =
  /** The page couldn't be read: ask for `details`. Nothing was saved. */
  | { outcome: "needs_details"; source: string }
  | {
      /** marked: jobvr had the job, now applied; already: it was applied before. */
      outcome: "added" | "marked" | "already";
      job: { id: string; title: string; companyName: string };
      /** When you last applied to the same title at this company, through another posting. */
      earlierAppliedAt: Date | null;
    };

/**
 * Adds a job you applied to from its link, whatever the filters say. A job jobvr
 * already has (this posting, or another list's copy in the feed) is marked instead.
 */
export const addAppliedJob = async (
  input: AddJobInput,
  options: AddJobOptions,
): Promise<AddJobResult> => {
  const { database, registry, http, now, signal } = options;
  const { db } = database;
  const log = (options.logger ?? silentLogger).child({ module: "jobs" });

  const url = asUrl(input.url);
  if (!url) throw new InvalidError("Paste a link to the job");
  const adapter = registry.find((a) => a.fetchJob && a.jobIdInLink?.(url.href));
  const sourceJobId = adapter?.jobIdInLink?.(url.href);
  if (!adapter || !sourceJobId) {
    const labels = registry.filter((a) => a.fetchJob).map((a) => a.label);
    throw new InvalidError(`Only links to a ${labels.join(" or ")} job work for now`);
  }
  const id = canonicalId(adapter, sourceJobId);

  const [stored] = await db
    .select({
      id: jobs.id,
      title: jobs.title,
      companyName: jobs.companyName,
      state: jobs.state,
    })
    .from(jobs)
    .leftJoin(jobSources, eq(jobSources.jobId, jobs.id))
    .where(
      or(
        eq(jobs.id, id),
        and(eq(jobSources.source, adapter.id), eq(jobSources.sourceJobId, sourceJobId)),
      ),
    )
    .limit(1);
  if (stored) {
    const { state, ...job } = stored;
    if (state === "applied") return { outcome: "already", job, earlierAppliedAt: null };
    await setJobState(db, job.id, "applied", now);
    return { outcome: "marked", job, earlierAppliedAt: null };
  }

  let listing: SourceJob | null;
  if (input.details) {
    const { companyName, title, location } = input.details;
    listing = {
      source: adapter.id,
      sourceJobId,
      companyName,
      title,
      locations: location ? [location] : [],
      url: url.origin + url.pathname,
      postedAt: now,
      postedAtPrecision: "day",
    };
  } else {
    listing =
      (await adapter.fetchJob?.(sourceJobId, { http, signal }).catch((err: unknown) => {
        if (!(err instanceof HttpError)) throw err;
        log.warn({ err }, `couldn't read ${adapter.label} job ${sourceJobId}`);
        return null;
      })) ?? null;
  }
  if (!listing) return { outcome: "needs_details", source: adapter.label };

  const { settings } = await getSettingsState(db);
  const company = resolveCompany(indexCompanies(await listCompanies(db)), listing.companyName);
  const posted = adjustedPostedAt(listing.postedAt, listing.postedAtPrecision);
  const salary = annualUsd(listing.salary);
  const job = {
    id,
    companyId: company?.id ?? null,
    companyName: company?.name ?? listing.companyName,
    title: listing.title,
    locations: listing.locations,
    url: listing.url,
    primarySource: listing.source,
    firstSeenAt: now,
    effectiveAt: initialEffectiveAt(now, posted),
    salaryMinUsd: salary.min,
    salaryMaxUsd: salary.max,
    state: "applied" as const,
    appliedAt: now,
    baseline: false,
    notifiedAt: now,
    closedAt: null,
    updatedAt: now,
  };
  const role = { ...job, tier: "Unlisted" as const, sources: [] };
  const others = await loadJobViews(db, inArray(jobs.state, ["new", "saved", "applied"]));
  const copies = others.filter(
    (j) =>
      j.state !== "applied" && !j.closedAt && repostKey(j, settings) === repostKey(role, settings),
  );
  const earlier = others
    .filter((j) => j.state === "applied" && roleBase(j) === roleBase(role))
    .map((j) => j.appliedAt?.getTime() ?? 0);
  const earlierAppliedAt = Math.max(0, ...earlier) > 0 ? new Date(Math.max(...earlier)) : null;

  const description = listing.description?.trim().slice(0, DESCRIPTION_MAX) || null;
  const target = copies[0] ?? job;
  try {
    await db.transaction(async (tx) => {
      for (const c of copies) await setJobState(tx, c.id, "applied", now);
      if (copies.length === 0) await tx.insert(jobs).values(job);
      await tx.insert(jobSources).values({
        source: listing.source,
        sourceJobId,
        jobId: target.id,
        url: listing.url,
        urlKey: urlKey(listing.url),
        title: listing.title,
        // Null unless its list named it: the poll then doesn't close it for being off the list
        category: listing.meta?.category ?? null,
        postedAt: listing.postedAt,
        postedAtPrecision: listing.postedAtPrecision,
        requiredYears: description ? (requiredYears(description) ?? 0) : null,
        description,
      });
    });
  } catch (err) {
    // A poll, or a second press of Add, stored it meanwhile
    if (isUniqueViolation(err)) throw new ConflictError("That job was just added; try again");
    throw err;
  }
  log.info({ job: target.id }, `added ${target.title} at ${target.companyName} to applied by link`);
  return {
    outcome: copies.length > 0 ? "marked" : "added",
    job: { id: target.id, title: target.title, companyName: target.companyName },
    earlierAppliedAt,
  };
};
