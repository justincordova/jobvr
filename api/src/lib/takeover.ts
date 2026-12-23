import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { activeRun, claimActiveRun, type Database } from "@jobvr/core";
import type { Logger } from "pino";

export const TICK_MS = 5_000;
const CHECK_EVERY_TICKS = 4;
/** A tick this late means the machine was asleep. */
export const SLEEP_GAP_MS = 30_000;

export type StandDownReason = "another machine took over" | "this machine was asleep";

/**
 * One machine runs jobvr at a time: the one started last. Starting writes this start's id
 * to the shared database, and a copy that finds another id there turns itself off.
 *
 * `dir` is shared with the other containers (see deploy/keep-running.sh): a new `off` file
 * stops them all. `claimed` there tells a restart after a crash, which must not take
 * control back, from a real start.
 */
export const createTakeover = ({
  db,
  runId,
  dir,
  stopAfterSleep,
  onStandDown,
  log,
  now = Date.now,
}: {
  db: Database["db"];
  runId: string;
  dir: string;
  stopAfterSleep: boolean;
  onStandDown: (reason: StandDownReason) => void;
  log: Pick<Logger, "info" | "warn" | "error">;
  now?: () => number;
}) => {
  let timer: NodeJS.Timeout | undefined;
  let done = false;
  let checking = false;
  let ticks = 0;
  let lastTick = now();

  const standDown = async (reason: StandDownReason) => {
    if (done) return;
    try {
      await writeFile(join(dir, "off"), `${reason}\n`);
    } catch (err) {
      // Without the file the wrapper would only start it again
      log.error({ err }, `${reason}, but jobvr couldn't turn itself off`);
      return;
    }
    done = true;
    clearInterval(timer);
    log.info({}, `${reason}: turning jobvr off here until it's started again`);
    onStandDown(reason);
  };

  const check = async () => {
    if (checking || done) return;
    checking = true;
    try {
      const current = await activeRun(db);
      if (current && current !== runId) await standDown("another machine took over");
    } catch (err) {
      // Offline, or just awake: the next check settles it
      log.warn({ err }, "couldn't check which machine is running jobvr");
    } finally {
      checking = false;
    }
  };

  const tick = async () => {
    const gap = now() - lastTick;
    lastTick = now();
    const slept = gap >= SLEEP_GAP_MS;
    if (slept && stopAfterSleep) return standDown("this machine was asleep");
    if (slept || ++ticks % CHECK_EVERY_TICKS === 0) await check();
  };

  return {
    /** Takes control on a real start; after a crash only checks it's still in control. */
    async start(): Promise<void> {
      const claimed = await readFile(join(dir, "claimed"), "utf8").catch(() => "");
      if (claimed === runId) await check();
      else {
        await claimActiveRun(db, runId);
        try {
          await writeFile(join(dir, "claimed"), runId);
        } catch (err) {
          log.error({ err }, "can't write the control folder: jobvr won't turn off by itself");
          return;
        }
      }
      if (done) return;
      lastTick = now();
      timer = setInterval(() => void tick(), TICK_MS);
      timer.unref();
    },
    tick,
    stop: () => clearInterval(timer),
  };
};
