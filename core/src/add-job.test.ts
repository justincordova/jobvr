import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type AddJobInput, addAppliedJob } from "./add-job";
import type { Database } from "./db/client";
import { companies, jobSources, jobs, settings } from "./db/schema";
import { InvalidError } from "./errors";
import { HttpError } from "./http";
import { runPoll } from "./poll/run-poll";
import { createCompany } from "./repos/companies";
import type { FetchResult, SourceAdapter, SourceJob } from "./sources/types";
import { createTestDatabase, fakeHttp } from "./testing";

const NOW = new Date("2026-12-24T18:00:00Z");
const EARLIER = new Date("2026-11-23T15:00:00Z");
const LINK = "https://list.example/jobs/abc";

let page: SourceJob | null | Error;
let reads = 0;
let listed: FetchResult = { status: "not_modified" };
const list: SourceAdapter = {
  id: "jobright",
  label: "Jobright",
  kind: "aggregator",
  idPrefix: "jr",
  concurrency: 1,
  fetch: async () => listed,
  jobIdInLink: (url) => /^https:\/\/list\.example\/jobs\/(\w+)/.exec(url)?.[1] ?? null,
  fetchJob: async () => {
    reads++;
    if (page instanceof Error) throw page;
    return page;
  },
};
const { http } = fakeHttp({});

let database: Database;
beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(() => database.close());
beforeEach(async () => {
  reads = 0;
  page = {
    source: "jobright",
    sourceJobId: "abc",
    companyName: "Acme Inc",
    title: "Software Engineer",
    locations: ["New York, NY"],
    url: LINK,
    postedAt: new Date("2026-12-24T00:00:00Z"),
    postedAtPrecision: "day",
    description: "Requires 5+ years of experience.",
  };
  await database.db.delete(jobs);
  await database.db.delete(companies);
  await database.db.delete(settings);
});

const add = (input: Partial<AddJobInput> = {}) =>
  addAppliedJob({ url: LINK, ...input }, { database, registry: [list], http, now: NOW });
const store = async (id: string, extra: Partial<typeof jobs.$inferInsert> = {}) => {
  await database.db.insert(jobs).values({
    id,
    companyName: "Acme",
    title: "Software Engineer",
    locations: ["New York, NY"],
    url: `https://example.com/${id}`,
    primarySource: "simplify",
    firstSeenAt: EARLIER,
    effectiveAt: EARLIER,
    ...extra,
  });
};
const all = () => database.db.select().from(jobs);

describe("addAppliedJob", () => {
  it("adds the job as applied, linked to its company, whatever the filters say", async () => {
    const company = await createCompany(database.db, {
      name: "Acme",
      tier: "B",
      track: false,
      ats: "other",
      status: "manual_only",
    });
    expect(await add({ url: `${LINK}?utm=x` })).toEqual({
      outcome: "added",
      job: { id: "jr:abc", title: "Software Engineer", companyName: "Acme" },
      earlierAppliedAt: null,
    });
    expect(await all()).toMatchObject([
      { state: "applied", appliedAt: NOW, notifiedAt: NOW, companyId: company.id, url: LINK },
    ]);
    const [source] = await database.db.select().from(jobSources);
    expect(source).toMatchObject({ sourceJobId: "abc", jobId: "jr:abc", requiredYears: 5 });
  });

  it("marks a job it already has without reading the page, then says it's there", async () => {
    await store("jr:abc", { state: "hidden" });
    expect(await add()).toMatchObject({ outcome: "marked", job: { id: "jr:abc" } });
    expect(await add()).toMatchObject({ outcome: "already" });
    expect(await all()).toMatchObject([{ state: "applied", appliedAt: NOW }]);
    expect(reads).toBe(0);
  });

  it("finds the job when this posting was merged into another list's copy", async () => {
    await store("gh:1");
    await database.db.insert(jobSources).values({
      source: "jobright",
      sourceJobId: "abc",
      jobId: "gh:1",
      url: LINK,
      title: "Software Engineer",
      postedAt: EARLIER,
      postedAtPrecision: "day",
    });
    expect(await add()).toMatchObject({ outcome: "marked", job: { id: "gh:1" } });
  });

  it("marks another list's copy of the role instead of adding a second", async () => {
    await store("sj:1");
    expect(await add()).toMatchObject({ outcome: "marked", job: { id: "sj:1" } });
    expect(await all()).toMatchObject([{ id: "sj:1", state: "applied" }]);
    const [source] = await database.db.select().from(jobSources);
    expect(source).toMatchObject({ sourceJobId: "abc", jobId: "sj:1" });
  });

  it("adds a newer posting of a role applied to before, and says when", async () => {
    await store("jr:old", { state: "applied", appliedAt: EARLIER });
    expect(await add()).toMatchObject({ outcome: "added", earlierAppliedAt: EARLIER });
    const [old] = await database.db.select().from(jobs).where(eq(jobs.id, "jr:old"));
    expect(old?.appliedAt).toEqual(EARLIER);
    expect(await all()).toHaveLength(2);
  });

  it("asks for the details when the page can't be read, and adds the job with them", async () => {
    for (const unreadable of [null, new HttpError("HTTP 403", 403)]) {
      page = unreadable;
      expect(await add()).toEqual({ outcome: "needs_details", source: "Jobright" });
    }
    expect(await all()).toEqual([]);
    reads = 0;
    const details = { companyName: "Acme", title: "Developer" };
    expect(await add({ details })).toMatchObject({ outcome: "added", job: { id: "jr:abc" } });
    expect(reads).toBe(0);
    expect(await all()).toMatchObject([{ title: "Developer", locations: [], state: "applied" }]);
  });

  it("stays open while its list never had it, and closes once it was listed and dropped", async () => {
    await add();
    const poll = async (rows: SourceJob[]) => {
      listed = { status: "ok", etag: null, jobs: rows, invalidCount: 0 };
      await runPoll({ database, registry: [list], http, force: true, now: () => NOW });
      return (await all()).find((j) => j.id === "jr:abc");
    };
    const row = (id: string): SourceJob => ({
      ...(page as SourceJob),
      sourceJobId: id,
      title: `Software Engineer ${id}`,
      url: `https://list.example/jobs/${id}`,
      meta: { active: true, visible: true, category: "Software Engineering" },
    });
    expect((await poll([row("other")]))?.closedAt).toBeNull();
    expect((await poll([row("other"), row("abc")]))?.closedAt).toBeNull();
    expect(await poll([row("other")])).toMatchObject({ state: "applied", closedAt: NOW });
  });

  it("refuses text that isn't a link, and links it can't read", async () => {
    await expect(add({ url: "acme" })).rejects.toThrow(InvalidError);
    await expect(add({ url: "https://www.ziprecruiter.com/jobs/1" })).rejects.toThrow(
      "Only links to a Jobright job work for now",
    );
  });
});
