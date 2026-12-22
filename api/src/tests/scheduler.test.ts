import {
  createCompany,
  getSettingsState,
  type Registry,
  type SourceAdapter,
  schema,
} from "@jobvr/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DATABASE_CHECK_MS, STUCK_TICK_MS, startScheduler } from "@/scheduler";
import { setupTestDeps } from "./helpers";

const silent = {
  child: () => silent,
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  fatal: () => {},
};

describe("scheduler", () => {
  const ctx = setupTestDeps(beforeAll, afterAll);

  it("stop() aborts a running poll and waits for it, without writing a half poll", async () => {
    let started!: () => void;
    const fetching = new Promise<void>((r) => {
      started = r;
    });
    // A source that hangs until the poll is aborted (like a board timing out)
    const hanging: SourceAdapter = {
      id: "simplify",
      label: "SimplifyJobs",
      kind: "aggregator",
      idPrefix: "sj",
      concurrency: 1,
      fetch: ({ signal }) =>
        new Promise((_, reject) => {
          started();
          signal?.addEventListener("abort", () => reject(signal.reason));
        }),
    };
    const registry: Registry = [hanging];
    const scheduler = startScheduler({
      database: ctx.database,
      registry,
      publicUrl: "http://localhost:5173",
      logger: silent as never,
    });
    const tick = scheduler.tick();
    await fetching;
    const t0 = performance.now();
    await scheduler.stop();
    await tick;
    expect(performance.now() - t0).toBeLessThan(1_000);
    // Nothing was recorded: the next start polls again
    expect((await getSettingsState(ctx.database.db)).lastPollAt).toBeNull();
    // Stopped: later ticks do nothing
    await scheduler.tick();
    expect((await getSettingsState(ctx.database.db)).lastPollAt).toBeNull();
  });

  it("stop() aborts a board search in flight", async () => {
    await createCompany(ctx.database.db, {
      name: "Initech",
      tier: "B",
      track: false,
      ats: "greenhouse",
      slug: "initech-old",
      status: "needs_review",
    });
    let started!: () => void;
    const probing = new Promise<void>((r) => {
      started = r;
    });
    // A board that hangs until the search is aborted
    const hanging: SourceAdapter = {
      id: "greenhouse",
      label: "Greenhouse",
      kind: "ats",
      idPrefix: "gh",
      concurrency: 1,
      fetch: async () => ({ status: "not_modified" }),
      probe: (_slug, { signal }) =>
        new Promise((_, reject) => {
          started();
          signal?.addEventListener("abort", () => reject(signal.reason));
        }),
    };
    const scheduler = startScheduler({
      database: ctx.database,
      registry: [hanging],
      publicUrl: "http://localhost:5173",
      logger: silent as never,
    });
    const tick = scheduler.tick();
    await probing;
    const t0 = performance.now();
    await scheduler.stop();
    await tick;
    expect(performance.now() - t0).toBeLessThan(1_000);
    await ctx.database.db.delete(schema.companies);
  });

  it("polls as soon as a stopped database is back", async () => {
    await ctx.database.db.update(schema.settings).set({ lastPollAt: null });
    const fetch = vi.fn(async () => ({ status: "not_modified" as const }));
    const source: SourceAdapter = {
      id: "simplify",
      label: "SimplifyJobs",
      kind: "aggregator",
      idPrefix: "sj",
      concurrency: 1,
      fetch,
    };
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const query = vi.spyOn(ctx.database.pool, "query");
    const scheduler = startScheduler({
      database: ctx.database,
      registry: [source],
      publicUrl: "http://localhost:5173",
      logger: silent as never,
    });
    try {
      // Answering all along: nothing to catch up on
      await vi.advanceTimersByTimeAsync(DATABASE_CHECK_MS);
      await query.mock.results[0]?.value;
      expect(fetch).not.toHaveBeenCalled();

      query.mockImplementationOnce(() => Promise.reject(new Error("ECONNREFUSED")));
      await vi.advanceTimersByTimeAsync(DATABASE_CHECK_MS);
      expect(query).toHaveBeenCalledTimes(2);
      expect(fetch).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(DATABASE_CHECK_MS);
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    } finally {
      await scheduler.stop();
      query.mockRestore();
      vi.useRealTimers();
    }
  });

  it("asks for a restart once when a tick hangs past STUCK_TICK_MS", async () => {
    let started!: () => void;
    const fetching = new Promise<void>((r) => {
      started = r;
    });
    let release!: () => void;
    // Never settles on its own, not even when aborted: what a hung request looks like
    const stuck: SourceAdapter = {
      id: "simplify",
      label: "SimplifyJobs",
      kind: "aggregator",
      idPrefix: "sj",
      concurrency: 1,
      fetch: () =>
        new Promise((resolve) => {
          started();
          release = () => resolve({ status: "not_modified" });
        }),
    };
    const onStuck = vi.fn();
    // An earlier test's tick polled: make this one due
    await ctx.database.db.update(schema.settings).set({ lastPollAt: null });
    const scheduler = startScheduler({
      database: ctx.database,
      registry: [stuck],
      publicUrl: "http://localhost:5173",
      logger: silent as never,
      onStuck,
    });
    const tick = scheduler.tick();
    await fetching;
    await scheduler.tick();
    expect(onStuck).not.toHaveBeenCalled();
    const now = performance.now();
    const clock = vi.spyOn(performance, "now").mockReturnValue(now + STUCK_TICK_MS + 1);
    try {
      await scheduler.tick();
      await scheduler.tick();
      expect(onStuck).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
      release();
      await tick;
      await scheduler.stop();
    }
  });

  it("logs a crashing task and still runs the ones after it", async () => {
    const errors: string[] = [];
    const logger = {
      ...silent,
      child: () => logger,
      error: (_fields: unknown, msg: string) => void errors.push(msg),
    };
    // No usable database: every task throws
    const broken = { ...ctx.database, db: undefined as never };
    const scheduler = startScheduler({
      database: broken,
      registry: [],
      publicUrl: "http://localhost:5173",
      logger: logger as never,
    });
    await scheduler.tick();
    await scheduler.stop();
    expect(errors).toEqual([
      "poll crashed; the next tick tries again",
      // Pushes go out before the slower company upkeep
      "notify crashed; the next tick tries again",
      "auto-add crashed; the next tick tries again",
      // No AI rater configured: the tiers step has nothing to do
      "heal crashed; the next tick tries again",
      "list boards crashed; the next tick tries again",
      "cleanup crashed; the next tick tries again",
      "backup check crashed; the next tick tries again",
      "poll check crashed; the next tick tries again",
    ]);
  });
});
