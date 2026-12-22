import {
  type AutoTierState,
  createAutoTierState,
  createHttpClient,
  createNtfyNotifier,
  type Database,
  formatDuration,
  type Logger,
  type Registry,
  runAutoAddCompanies,
  runAutoTier,
  runBackupCheck,
  runCleanup,
  runFindListBoards,
  runHealCompanies,
  runNotify,
  runPoll,
  runPollStallCheck,
  SCHEDULER_FIRST_TICK_MS,
  SCHEDULER_TICK_MS,
  type TierRater,
  WAKE_CHECK_MS,
  WAKE_GAP_MS,
} from "@jobvr/core";

/**
 * Time the tiers and heal steps each start new work for in one tick (a call
 * or search in flight still finishes); the rest waits for the next tick.
 */
export const UPKEEP_BUDGET_MS = 60_000;
/**
 * A tick still running after this long is hung (a request or query that never
 * settles), far past the poll's 5-minute budget and the upkeep budgets. Nothing
 * else would end it: every later tick is skipped and no poll runs again.
 */
export const STUCK_TICK_MS = 30 * 60_000;

/** How often the scheduler checks that the database answers. */
export const DATABASE_CHECK_MS = 15_000;

export interface SchedulerOptions {
  database: Database;
  registry: Registry;
  ntfyUrl?: string;
  publicUrl: string;
  logger: Logger;
  /** Rates new companies' tiers; unset or null without OPENAI_API_KEY. */
  tierRater?: TierRater | null;
  tierState?: AutoTierState;
  /** Called once when a tick hangs past STUCK_TICK_MS: restart the process (Docker brings it back). */
  onStuck?: () => void;
}

/**
 * In-process scheduler: one tick 10 s after boot, then every 5 minutes, never
 * two at once. Each task checks whether it's due (poll and notify also take an
 * advisory lock), so settings changes apply on the next tick. On AWS this becomes
 * an EventBridge rule.
 */
export const startScheduler = (options: SchedulerOptions) => {
  const { database, registry, logger } = options;
  // Tasks get the root logger and tag their own lines (poll, notify, cleanup)
  const log = logger.child({ module: "scheduler" });
  const http = createHttpClient();
  const notifier = options.ntfyUrl ? createNtfyNotifier(options.ntfyUrl) : null;
  // Boards that failed the auto-add check, so each is retried once a day, not every tick
  const autoAddFailures = new Map<string, number>();
  // Broken boards searched lately, so each is searched every few hours, not every tick
  const healAttempts = new Map<string, number>();
  // List-only companies whose board was checked lately (once a day each)
  const listBoardAttempts = new Map<string, number>();
  const tierState = options.tierState ?? createAutoTierState();
  let running: number | null = null;
  let stuckReported = false;
  let current: Promise<void> = Promise.resolve();
  const stopping = new AbortController();
  const startedAt = new Date();
  const backupSeen: { since: Date | null } = { since: null };

  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      log.error({ err, task: name }, `${name} crashed; the next tick tries again`);
    }
  };

  const runTick = async () => {
    if (stopping.signal.aborted) return;
    if (running !== null) {
      const runningForMs = performance.now() - running;
      if (runningForMs >= STUCK_TICK_MS && options.onStuck && !stuckReported) {
        stuckReported = true;
        log.error(
          { runningForMs: Math.round(runningForMs) },
          `a tick has hung for ${formatDuration(runningForMs)}; restarting so polls resume`,
        );
        options.onStuck();
        return;
      }
      log.warn(
        { runningForMs: Math.round(runningForMs) },
        `tick skipped: the previous tick is still running after ${formatDuration(runningForMs)}`,
      );
      return;
    }
    running = performance.now();
    try {
      await step("poll", () =>
        runPoll({ database, registry, http, logger, signal: stopping.signal }),
      );
      // After a stop, nothing new starts (a push mid-send still finishes and is marked)
      if (stopping.signal.aborted) return;
      // Right after the poll, so company upkeep never delays a push
      await step("notify", () =>
        runNotify({ database, registry, notifier, publicUrl: options.publicUrl, logger }),
      );
      if (stopping.signal.aborted) return;
      const signal = stopping.signal;
      await step("auto-add", () =>
        runAutoAddCompanies({
          database,
          registry,
          http,
          logger,
          failures: autoAddFailures,
          signal,
        }),
      );
      if (stopping.signal.aborted) return;
      await step("tiers", () =>
        runAutoTier({
          database,
          rater: options.tierRater ?? null,
          state: tierState,
          logger,
          budgetMs: UPKEEP_BUDGET_MS,
          signal,
        }),
      );
      if (stopping.signal.aborted) return;
      await step("heal", () =>
        runHealCompanies({
          database,
          registry,
          http,
          logger,
          attempts: healAttempts,
          budgetMs: UPKEEP_BUDGET_MS,
          signal,
        }),
      );
      if (stopping.signal.aborted) return;
      await step("list boards", () =>
        runFindListBoards({
          database,
          registry,
          http,
          logger,
          attempts: listBoardAttempts,
          signal,
        }),
      );
      if (stopping.signal.aborted) return;
      await step("cleanup", () => runCleanup({ database, logger }));
      if (stopping.signal.aborted) return;
      await step("backup check", () =>
        runBackupCheck({ database, notifier, logger, seen: backupSeen }),
      );
      if (stopping.signal.aborted) return;
      await step("poll check", () =>
        runPollStallCheck({ database, notifier, bootedAt: startedAt, logger }),
      );
      log.debug({}, `tick done in ${formatDuration(performance.now() - running)}`);
    } finally {
      running = null;
    }
  };
  log.info(
    { tickMs: SCHEDULER_TICK_MS, firstTickMs: SCHEDULER_FIRST_TICK_MS, push: Boolean(notifier) },
    `scheduler started: first tick in ${formatDuration(SCHEDULER_FIRST_TICK_MS)}, then every ${formatDuration(SCHEDULER_TICK_MS)}${notifier ? "" : " (NTFY_URL unset: no pushes)"}`,
  );

  const tick = () => {
    // A skipped tick returns at once; only a tick that runs is what stop() waits for
    if (running !== null || stopping.signal.aborted) return runTick();
    current = runTick();
    return current;
  };
  const first = setTimeout(() => void tick(), SCHEDULER_FIRST_TICK_MS);
  const interval = setInterval(() => void tick(), SCHEDULER_TICK_MS);
  // After a sleep or hibernate, tick now instead of waiting out the paused interval
  let lastCheck = Date.now();
  const wake = setInterval(() => {
    const now = Date.now();
    const gap = now - lastCheck;
    lastCheck = now;
    if (gap < WAKE_CHECK_MS + WAKE_GAP_MS) return;
    log.info({ sleptMs: gap }, `woke after ${formatDuration(gap)}: ticking now`);
    void tick();
  }, WAKE_CHECK_MS);
  // Once a stopped database is back, tick now: every tick while it was down failed
  let databaseDown = false;
  let checkingDatabase = false;
  const checkDatabase = async () => {
    if (checkingDatabase) return;
    checkingDatabase = true;
    try {
      await database.pool.query("select 1");
      // A tick still running may have failed its poll already: wait for it to end
      if (!databaseDown || running !== null || stopping.signal.aborted) return;
      databaseDown = false;
      log.info({}, "database is back: ticking now");
      void tick();
    } catch (err) {
      if (databaseDown || stopping.signal.aborted) return;
      databaseDown = true;
      log.warn({ err }, "database unreachable; polls resume once it's back");
    } finally {
      checkingDatabase = false;
    }
  };
  const databaseCheck = setInterval(() => void checkDatabase(), DATABASE_CHECK_MS);
  return {
    tick,
    /** Stops ticking, aborts a running poll, and resolves when the running tick is done. */
    stop: async () => {
      clearTimeout(first);
      clearInterval(interval);
      clearInterval(wake);
      clearInterval(databaseCheck);
      stopping.abort();
      await current;
    },
  };
};
