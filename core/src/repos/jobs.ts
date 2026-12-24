import { and, asc, desc, eq, gt, gte, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { JobState, TierFilter } from "../constants";
import type { DbOrTx } from "../db/client";
import { companies, type JobRow, jobSources, jobs } from "../db/schema";
import { NotFoundError } from "../errors";
import { type KeyLine, keyLines } from "../key-lines";
import {
  isEntryLevelTitle,
  isVisible,
  matchedLocationLabels,
  passesLocationRule,
  type SourceKind,
} from "../matching";
import { normalizeCompanyName, tokenize } from "../normalize";
import { rankScore } from "../rank";
import { easternDate, startOfEasternDay } from "../schedule";
import { REMOTE_US_LABEL, type Settings } from "../settings";
import { getAdapter } from "../sources/registry";
import type { Registry } from "../sources/types";
import { getSettingsState, setSettingsTimestamp } from "./settings";

export const JOB_VIEWS = ["feed", "saved", "applied", "hidden"] as const;
export const JOB_AGES = ["1h", "today", "3d", "1w", "all"] as const;
export type JobViewName = (typeof JOB_VIEWS)[number];
export type JobAge = (typeof JOB_AGES)[number];

export interface JobQuery {
  view?: JobViewName;
  age?: JobAge;
  location?: string[];
  /** Company ids and/or "unlisted". */
  company?: string[];
  tier?: TierFilter[];
  source?: string[];
  /** "entry": only entry-level jobs (see `entryLevel`). */
  level?: "entry";
  /**
   * "newest" (by posting time; the default), "oldest" (the same reversed) or
   * "applied" (latest applied first; the applied view's default).
   */
  sort?: JobSort;
  /** Text search: every word must appear in the title, company or locations. */
  q?: string;
  /** Rows to return (default 500, at most MAX_JOBS_LIMIT); `total` says how many matched. */
  limit?: number;
}

export const JOB_SORTS = ["newest", "oldest", "applied"] as const;
export type JobSort = (typeof JOB_SORTS)[number];

export interface JobSourceView {
  source: string;
  url: string;
  title: string;
  category: string | null;
  removedAt: Date | null;
  requiredYears: number | null;
}

export interface JobRecord {
  id: string;
  title: string;
  companyId: string | null;
  companyName: string;
  tier: TierFilter;
  locations: string[];
  url: string;
  primarySource: string;
  firstSeenAt: Date;
  effectiveAt: Date;
  salaryMinUsd: number | null;
  salaryMaxUsd: number | null;
  state: JobState;
  appliedAt: Date | null;
  baseline: boolean;
  closedAt: Date | null;
  notifiedAt: Date | null;
  sources: JobSourceView[];
}

/**
 * `entryLevel`: the title says so, or SimplifyJobs (a new-grad-only list) lists it.
 * `matchedLocations`: the location strings that match an enabled location, so
 * the feed can show "King of Prussia, PA" before "Farmington Hills, MI".
 */
export type JobWithFlags = JobRecord & {
  isNew: boolean;
  entryLevel: boolean;
  matchedLocations: string[];
  /** Other postings of the same role (see `collapseReposts`), newest first. */
  duplicateIds: string[];
};

/**
 * The words of a job's places, with the US named one way: Jobright lists one
 * role as both "United States, US" and "United States".
 */
const placeWords = (locations: readonly string[]): string => {
  const words = new Set<string>();
  for (const l of locations) {
    const text = tokenize(l)
      .join(" ")
      .replace(/\bunited states( of america)?\b|\busa\b/g, "us");
    for (const w of text.split(" ").filter(Boolean)) words.add(w);
  }
  return [...words].sort().join(" ");
};

const ROMAN_LEVEL: Record<string, string> = { "1": "i", "2": "ii", "3": "iii", "4": "iv" };
/** A title's words, with a level written either way: Pathward's "Software Engineer 1" is "… I". */
const titleWords = (title: string): string[] => tokenize(title).map((t) => ROMAN_LEVEL[t] ?? t);

/**
 * Same company, same title, same places: a company posting one role several
 * times (H2O.ai's three "Software Engineer" listings). Places are your location
 * labels they match, so a list naming them its own way is the same role (Quora's
 * remote new-grad role: "United States" on Jobright, "Remote - Multiple
 * Locations; Canada" on Ashby); one matching none goes by its place names.
 * Distinct postings stay separate in the database; the feed shows one row.
 */
export const repostKey = (j: JobRecord, s: Pick<Settings, "locations">) => {
  const labels = matchedLocationLabels(j.locations, s);
  return [
    j.companyId ?? normalizeCompanyName(j.companyName),
    titleWords(j.title).join(" "),
    labels.length > 0 ? `@${labels.join("|")}` : placeWords(j.locations),
  ].join("\u0000");
};

/** Keeps the first (newest) job of each repost group and lists the others on it. */
export const collapseReposts = <T extends JobRecord>(
  list: readonly T[],
  s: Pick<Settings, "locations">,
): (T & { duplicateIds: string[] })[] => {
  const groups = new Map<string, T & { duplicateIds: string[] }>();
  for (const j of list) {
    const key = repostKey(j, s);
    const first = groups.get(key);
    if (first) first.duplicateIds.push(j.id);
    else groups.set(key, { ...j, duplicateIds: [] });
  }
  return [...groups.values()];
};

type RoleFields = Pick<JobRecord, "companyId" | "companyName" | "title" | "locations">;

/**
 * Company and title, minus bracketed parts with numbers in them and bare years: a
 * cohort's dates ("Specialist Programmer (Dec 2025-Aug 2027)"), "[2026]", "New Grad
 * 2026" or a requisition number. "(Backend)" stays, so specialties stay apart.
 */
export const roleBase = (j: RoleFields): string => {
  const title = titleWords(j.title.replace(/\([^)]*\d[^)]*\)|\[[^\]]*\d[^\]]*\]/g, " "))
    .filter((t) => !/^20\d\d$/.test(t))
    .join(" ");
  return `${j.companyId ?? normalizeCompanyName(j.companyName)}\u0000${title}`;
};

/**
 * The role at each of your location labels it matches ("NYC" and "New York, NY"
 * are one place). `anywhere`: it names no place of yours, only "United States"
 * or "Remote", so it may be the very role another copy lists by its city.
 */
const roleKeys = (
  j: RoleFields,
  s: Settings,
): { base: string; keys: string[]; anywhere: boolean } => {
  const base = roleBase(j);
  const labels = matchedLocationLabels(j.locations, s);
  return {
    base,
    keys: labels.map((label) => `${base}\u0000${label}`),
    anywhere: labels.length > 0 && labels.every((l) => l === REMOTE_US_LABEL),
  };
};

/** How far back an applied or hidden role still covers a new copy of it. */
export const HANDLED_ROLE_DAYS = 60;

/**
 * Tells whether a new job is a role you already applied to or hid recently. A
 * list can post one role again under a new id (Jobright did, for an MSCI role
 * already applied to) and name its place differently, so neither the poll's
 * merge nor `collapseReposts` catches it; that copy must not come back as new.
 *
 * A copy naming no place of yours ("United States") only counts across places for
 * a role you applied to (hiding a remote role says nothing about the same title in
 * your city), and not when both are on the same company board: there they're two
 * postings (one posting is one job), likely one per place.
 */
export const loadHandledRoles = async (
  db: DbOrTx,
  s: Settings,
  kindOf: (source: string) => SourceKind | undefined,
  now: Date,
): Promise<(j: JobRecord) => boolean> => {
  const cutoff = new Date(now.getTime() - HANDLED_ROLE_DAYS * 24 * HOUR);
  const rows = await loadJobViews(
    db,
    and(
      inArray(jobs.state, ["applied", "hidden"]),
      // When it was applied to or hidden, not when it was first seen
      or(gte(jobs.appliedAt, cutoff), gte(jobs.updatedAt, cutoff)),
    ),
  );
  const boards = (j: JobRecord) =>
    new Set(j.sources.filter((src) => kindOf(src.source) === "ats").map((src) => src.source));
  type Handled = { boards: Set<string> };
  const byKey = new Set<string>();
  const byBase = new Map<string, Handled[]>();
  const appliedAnywhere = new Map<string, Handled[]>();
  const add = (map: Map<string, Handled[]>, key: string, h: Handled) =>
    map.set(key, [...(map.get(key) ?? []), h]);
  for (const r of rows) {
    const role = roleKeys(r, s);
    if (role.keys.length === 0) continue;
    const h = { boards: boards(r) };
    for (const k of role.keys) byKey.add(k);
    if (r.state !== "applied") continue;
    add(byBase, role.base, h);
    if (role.anywhere) add(appliedAnywhere, role.base, h);
  }
  return (j) => {
    if (j.state !== "new") return false;
    const role = roleKeys(j, s);
    if (role.keys.length === 0) return false;
    const mine = boards(j);
    const covers = (list: Handled[] | undefined) =>
      list?.some((h) => ![...h.boards].some((b) => mine.has(b))) ?? false;
    // Same title at the same place is one role however it's posted: the feed shows
    // such postings as one row (`collapseReposts`), and Save/Hide/Applied act on all
    return (
      role.keys.some((k) => byKey.has(k)) ||
      covers(appliedAnywhere.get(role.base)) ||
      (role.anywhere && covers(byBase.get(role.base)))
    );
  };
};

export interface JobList {
  jobs: JobWithFlags[];
  /** Rows matching the view and filters (after collapsing reposts), before `limit`. */
  total: number;
  lastVisitAt: Date | null;
  newSinceLastVisit: number;
  /**
   * The jobs counted in `newSinceLastVisit`, newest first (at most NEW_JOBS_SHOWN),
   * whatever the query's filters: the "new since your last visit" banner links them.
   */
  newJobs: JobWithFlags[];
}

export const NEW_JOBS_SHOWN = 20;

export const MAX_JOBS = 500;
export const MAX_JOBS_LIMIT = 5000;

/** Words of a search, matched as word prefixes ("back" finds "Backend"). */
const searchWords = (q: string | undefined) => (q ? tokenize(q) : []);
const matchesSearch = (j: JobRecord, words: readonly string[]) => {
  if (words.length === 0) return true;
  const haystack = tokenize([j.title, j.companyName, ...j.locations].join(" "));
  return words.every((w) => haystack.some((t) => t.startsWith(w)));
};
const HOUR = 3_600_000;

export const kindLookup =
  (registry: Registry) =>
  (source: string): SourceKind | undefined =>
    getAdapter(registry, source)?.kind;

/** Loads jobs (with sources and company tier) matching SQL conditions. */
export const loadJobViews = async (db: DbOrTx, where: SQL | undefined): Promise<JobRecord[]> => {
  const rows = await db
    .select({ job: jobs, tier: companies.tier })
    .from(jobs)
    .leftJoin(companies, eq(companies.id, jobs.companyId))
    .where(where)
    .orderBy(desc(jobs.effectiveAt), asc(jobs.id));
  if (rows.length === 0) return [];
  const sourcesByJob = new Map<string, JobSourceView[]>();
  const ids = rows.map((r) => r.job.id);
  for (let i = 0; i < ids.length; i += 5000) {
    const chunk = ids.slice(i, i + 5000);
    // Never the description: up to 20k chars per row, and only the detail panel shows it
    const srcRows = await db
      .select({
        jobId: jobSources.jobId,
        source: jobSources.source,
        url: jobSources.url,
        title: jobSources.title,
        category: jobSources.category,
        removedAt: jobSources.removedAt,
        requiredYears: jobSources.requiredYears,
      })
      .from(jobSources)
      .where(inArray(jobSources.jobId, chunk));
    for (const s of srcRows) {
      const list = sourcesByJob.get(s.jobId) ?? [];
      list.push({
        source: s.source,
        url: s.url,
        title: s.title,
        category: s.category,
        removedAt: s.removedAt,
        requiredYears: s.requiredYears,
      });
      sourcesByJob.set(s.jobId, list);
    }
  }
  return rows.map(({ job, tier }) =>
    toView(job, (tier as TierFilter | null) ?? "Unlisted", sourcesByJob.get(job.id) ?? []),
  );
};

const toView = (job: JobRow, tier: TierFilter, sources: JobSourceView[]): JobRecord => ({
  id: job.id,
  title: job.title,
  companyId: job.companyId,
  companyName: job.companyName,
  tier,
  locations: job.locations,
  url: job.url,
  primarySource: job.primarySource,
  firstSeenAt: job.firstSeenAt,
  effectiveAt: job.effectiveAt,
  salaryMinUsd: job.salaryMinUsd,
  salaryMaxUsd: job.salaryMaxUsd,
  state: job.state as JobState,
  appliedAt: job.appliedAt,
  baseline: job.baseline,
  closedAt: job.closedAt,
  notifiedAt: job.notifiedAt,
  sources,
});

/** The title says entry level, or a new-grad list has the job. */
export const isEntryLevelJob = (
  job: JobRecord,
  s: Settings,
  kindOf: (source: string) => SourceKind | undefined,
): boolean =>
  isEntryLevelTitle(job.title, s) || job.sources.some((src) => kindOf(src.source) === "aggregator");

/**
 * The pushable rule without `notified_at`: non-baseline, new/saved, tracked
 * tier, entry level when the feed is entry-level only, within max age,
 * visible. Shared by pushes and "new since last visit".
 */
export const isFreshMatch = (
  job: JobRecord,
  s: Settings,
  kindOf: (source: string) => SourceKind | undefined,
  now: Date,
): boolean =>
  !job.baseline &&
  (job.state === "new" || job.state === "saved") &&
  s.tiersToTrack.includes(job.tier) &&
  (!s.entryLevelOnly || isEntryLevelJob(job, s, kindOf)) &&
  now.getTime() - job.effectiveAt.getTime() <= s.maxJobAgeHours * HOUR &&
  isVisible(job, s, kindOf);

const ageCutoff = (age: JobAge, now: Date): Date | null => {
  switch (age) {
    case "1h":
      return new Date(now.getTime() - HOUR);
    case "today":
      return startOfEasternDay(now);
    case "3d":
      return new Date(now.getTime() - 72 * HOUR);
    case "1w":
      return new Date(now.getTime() - 7 * 24 * HOUR);
    case "all":
      return null;
  }
};

const VIEW_STATES: Record<JobViewName, JobState[]> = {
  feed: ["new", "saved"],
  saved: ["saved"],
  applied: ["applied"],
  hidden: ["hidden"],
};

/** Points for a stored job (see `rankScore`): which ones a push names first. */
export const scoreJob = (
  j: JobRecord,
  s: Settings,
  kindOf: (source: string) => SourceKind | undefined,
  now: Date,
): number => {
  const years = j.sources
    .map((src) => src.requiredYears)
    .filter((y): y is number => y !== null && y !== undefined);
  return rankScore(
    {
      effectiveAt: j.effectiveAt,
      tier: j.tier,
      entryTitle: isEntryLevelTitle(j.title, s),
      onNewGradList: j.sources.some((src) => kindOf(src.source) === "aggregator"),
      requiredYears: years.length > 0 ? Math.min(...years) : null,
      namedPlace: matchedLocationLabels(j.locations, s).some((l) => l !== REMOTE_US_LABEL),
    },
    now,
  );
};

export const defaultJobSort = (view: JobViewName): JobSort =>
  view === "applied" ? "applied" : "newest";

export const listJobs = async (
  db: DbOrTx,
  registry: Registry,
  query: JobQuery,
  now: Date,
): Promise<JobList> => {
  const { settings: s, lastVisitAt } = await getSettingsState(db);
  const kindOf = kindLookup(registry);
  const view = query.view ?? "feed";
  const age = query.age ?? "all";
  // An empty filter (`?tier=,`) filters nothing, like the other lists
  const tiers = query.tier?.length ? query.tier : view === "feed" ? s.tiersToTrack : undefined;
  const entryOnly = query.level === "entry" || (view === "feed" && s.entryLevelOnly);
  const applyV = view === "feed" || view === "hidden";

  const conds: SQL[] = [inArray(jobs.state, VIEW_STATES[view])];
  const cutoff = ageCutoff(age, now);
  if (cutoff) conds.push(gte(jobs.effectiveAt, cutoff));
  if (applyV) conds.push(isNull(jobs.closedAt));

  const entryLevel = (j: JobRecord) => isEntryLevelJob(j, s, kindOf);
  // Only the feed and "new since your last visit" leave copies out
  // Together, not one after another: each is a round trip to a possibly remote database
  const [handled, all, candidates] = await Promise.all([
    view === "feed" || lastVisitAt ? loadHandledRoles(db, s, kindOf, now) : () => false,
    loadJobViews(db, and(...conds)),
    lastVisitAt
      ? loadJobViews(
          db,
          and(
            inArray(jobs.state, ["new", "saved"]),
            eq(jobs.baseline, false),
            isNull(jobs.closedAt),
            gt(jobs.firstSeenAt, lastVisitAt),
            gte(jobs.effectiveAt, new Date(now.getTime() - s.maxJobAgeHours * HOUR)),
          ),
        )
      : [],
  ]);
  const isNew = (j: JobRecord) =>
    lastVisitAt !== null &&
    j.firstSeenAt > lastVisitAt &&
    isFreshMatch(j, s, kindOf, now) &&
    !handled(j);

  const words = searchWords(query.q);
  const filtered = all.filter((j) => {
    if (applyV && !isVisible(j, s, kindOf)) return false;
    if (view === "feed" && handled(j)) return false;
    if (tiers && !tiers.includes(j.tier)) return false;
    if (query.location?.length) {
      const labels = matchedLocationLabels(j.locations, s);
      if (!query.location.some((l) => labels.includes(l))) return false;
    }
    if (query.company?.length) {
      const key = j.companyId ?? "unlisted";
      if (!query.company.includes(key)) return false;
    }
    if (query.source?.length && !j.sources.some((src) => query.source?.includes(src.source))) {
      return false;
    }
    if (entryOnly && !entryLevel(j)) return false;
    if (!matchesSearch(j, words)) return false;
    return true;
  });

  const withFlags = (j: JobRecord & { duplicateIds: string[] }): JobWithFlags => ({
    ...j,
    isNew: isNew(j),
    entryLevel: entryLevel(j),
    matchedLocations: j.locations.filter((l) => passesLocationRule([l], s)),
  });

  let newSinceLastVisit = 0;
  let newJobs: JobWithFlags[] = [];
  if (lastVisitAt) {
    const fresh = collapseReposts(candidates.filter(isNew), s);
    newSinceLastVisit = fresh.length;
    newJobs = fresh.slice(0, NEW_JOBS_SHOWN).map(withFlags);
  }

  const sort = query.sort ?? defaultJobSort(view);
  // Already newest first from the query
  const rows = collapseReposts(filtered, s);
  if (sort === "oldest") rows.reverse();
  // Stable, so equal (or missing) dates stay newest first
  else if (sort === "applied") {
    rows.sort((a, b) => (b.appliedAt?.getTime() ?? 0) - (a.appliedAt?.getTime() ?? 0));
  }

  return {
    total: rows.length,
    jobs: rows.slice(0, Math.min(query.limit ?? MAX_JOBS, MAX_JOBS_LIMIT)).map(withFlags),
    lastVisitAt,
    newSinceLastVisit,
    newJobs,
  };
};

export const POSTING_DAYS = 14;

export interface PostingDay {
  /** Eastern calendar day, "2026-12-23". */
  date: string;
  count: number;
}

/**
 * Roles posted on each of the last POSTING_DAYS days, oldest first, today included.
 * Every state counts, closed ones too: hiding or applying doesn't change when a role
 * was posted.
 */
export const postingsPerDay = async (
  db: DbOrTx,
  registry: Registry,
  now: Date,
): Promise<PostingDay[]> => {
  const { settings: s } = await getSettingsState(db);
  const kindOf = kindLookup(registry);
  const today = easternDate(now);
  const dates = Array.from({ length: POSTING_DAYS }, (_, i) => {
    const day = new Date(`${today}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - (POSTING_DAYS - 1 - i));
    return day.toISOString().slice(0, 10);
  });
  // One day more than shown, so a daylight-saving change can't cut the first day short
  const since = new Date(now.getTime() - (POSTING_DAYS + 1) * 24 * HOUR);
  const recent = (await loadJobViews(db, gte(jobs.effectiveAt, since))).filter(
    (j) =>
      s.tiersToTrack.includes(j.tier) &&
      (!s.entryLevelOnly || isEntryLevelJob(j, s, kindOf)) &&
      isVisible({ ...j, closedAt: null }, s, kindOf),
  );
  const counts = new Map(dates.map((date) => [date, 0]));
  for (const j of collapseReposts(recent, s)) {
    const date = easternDate(j.effectiveAt);
    const count = counts.get(date);
    if (count !== undefined) counts.set(date, count + 1);
  }
  return dates.map((date) => ({ date, count: counts.get(date) ?? 0 }));
};

export const markVisit = (db: DbOrTx, now: Date): Promise<void> =>
  setSettingsTimestamp(db, "lastVisitAt", now);

/**
 * Moves a job between new / saved / hidden / applied. Marking applied stamps
 * `applied_at` the first time only; leaving applied keeps it, so undoing a
 * "not applied" restores the original date. Only an applied job's date means
 * anything (the API shows it for those only).
 */
export const setJobState = async (
  db: DbOrTx,
  id: string,
  state: JobState,
  now: Date,
): Promise<void> => {
  const [row] = await db
    .update(jobs)
    .set({
      state,
      ...(state === "applied" && { appliedAt: sql`coalesce(${jobs.appliedAt}, ${now})` }),
      updatedAt: now,
    })
    .where(eq(jobs.id, id))
    .returning({ id: jobs.id });
  if (!row) throw new NotFoundError("Job not found");
};

/**
 * Hides many jobs at once, or puts them back (`hidden: false`, its Undo). Saved and
 * applied jobs are never touched. Returns the ids that changed, for the Undo.
 */
export const setJobsHidden = async (
  db: DbOrTx,
  ids: readonly string[],
  hidden: boolean,
  now: Date,
): Promise<string[]> => {
  if (ids.length === 0) return [];
  const rows = await db
    .update(jobs)
    .set({ state: hidden ? "hidden" : "new", updatedAt: now })
    .where(and(inArray(jobs.id, [...ids]), eq(jobs.state, hidden ? "new" : "hidden")))
    .returning({ id: jobs.id });
  return rows.map((r) => r.id);
};

export interface JobDetails {
  id: string;
  /** The source the description came from (null when none has one). */
  source: string | null;
  description: string | null;
  keyLines: KeyLine[];
  /** Why the company has its tier (the AI's reason), when one is recorded. */
  tierReason: string | null;
}

/**
 * The description for the detail panel: the primary source's, else the
 * longest any source has (SimplifyJobs has none). Kept out of `listJobs`, so
 * the feed never loads description text.
 */
export const getJobDetails = async (db: DbOrTx, id: string): Promise<JobDetails> => {
  const [job] = await db
    .select({ primarySource: jobs.primarySource, tierReason: companies.tierReason })
    .from(jobs)
    .leftJoin(companies, eq(companies.id, jobs.companyId))
    .where(eq(jobs.id, id));
  if (!job) throw new NotFoundError("Job not found");
  const rows = await db
    .select({ source: jobSources.source, description: jobSources.description })
    .from(jobSources)
    .where(eq(jobSources.jobId, id));
  const withText = rows.filter((r) => r.description);
  const pick =
    withText.find((r) => r.source === job.primarySource) ??
    withText.sort((a, b) => (b.description?.length ?? 0) - (a.description?.length ?? 0))[0];
  const description = pick?.description ?? null;
  return {
    id,
    source: pick?.source ?? null,
    description,
    keyLines: keyLines(description),
    tierReason: job.tierReason,
  };
};
