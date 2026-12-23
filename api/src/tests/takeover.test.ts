import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activeRun } from "@jobvr/core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTakeover, SLEEP_GAP_MS, TICK_MS } from "@/lib/takeover";
import { setupTestDeps } from "./helpers";

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

describe("takeover", () => {
  const ctx = setupTestDeps(beforeAll, afterAll);
  let mac: string;
  let pc: string;
  let clock = 0;
  const running: { stop: () => void }[] = [];

  beforeEach(async () => {
    mac = await mkdtemp(join(tmpdir(), "jobvr-mac-"));
    pc = await mkdtemp(join(tmpdir(), "jobvr-pc-"));
  });
  afterEach(async () => {
    for (const t of running.splice(0)) t.stop();
    await rm(mac, { recursive: true });
    await rm(pc, { recursive: true, force: true });
  });

  const start = async (dir: string, runId: string, stopAfterSleep = false) => {
    const onStandDown = vi.fn();
    const takeover = createTakeover({
      db: ctx.database.db,
      runId,
      dir,
      stopAfterSleep,
      onStandDown,
      log,
      now: () => clock,
    });
    running.push(takeover);
    await takeover.start();
    const pass = async (ms: number, times = 1) => {
      for (let i = 0; i < times; i++) {
        clock += ms;
        await takeover.tick();
      }
    };
    return { onStandDown, pass };
  };
  const off = (dir: string) => readFile(join(dir, "off"), "utf8").catch(() => null);

  it("turns off the machine that ran it when another one starts", async () => {
    const first = await start(mac, "mac-1");
    await first.pass(TICK_MS, 8);
    expect(first.onStandDown).not.toHaveBeenCalled();

    const second = await start(pc, "pc-1");
    await first.pass(TICK_MS, 4);
    await second.pass(TICK_MS, 4);
    expect(first.onStandDown).toHaveBeenCalledExactlyOnceWith("another machine took over");
    expect(await off(mac)).toContain("another machine took over");
    expect(second.onStandDown).not.toHaveBeenCalled();
    expect(await off(pc)).toBeNull();
  });

  it("doesn't take control back when it restarts after a crash", async () => {
    await start(mac, "mac-1");
    await start(pc, "pc-1");
    const restarted = await start(mac, "mac-1");
    expect(restarted.onStandDown).toHaveBeenCalledOnce();
    expect(await activeRun(ctx.database.db)).toBe("pc-1");
  });

  it("keeps running after a crash when no other machine started", async () => {
    await start(mac, "mac-1");
    const restarted = await start(mac, "mac-1");
    expect(restarted.onStandDown).not.toHaveBeenCalled();
  });

  it("takes control again when it's started again by hand", async () => {
    await start(mac, "mac-1");
    await start(pc, "pc-1");
    const again = await start(mac, "mac-2");
    expect(again.onStandDown).not.toHaveBeenCalled();
    expect(await activeRun(ctx.database.db)).toBe("mac-2");
  });

  it("turns off after the machine slept, where that's asked for", async () => {
    const laptop = await start(mac, "mac-1", true);
    await laptop.pass(TICK_MS, 3);
    expect(laptop.onStandDown).not.toHaveBeenCalled();
    await laptop.pass(SLEEP_GAP_MS);
    expect(laptop.onStandDown).toHaveBeenCalledExactlyOnceWith("this machine was asleep");
  });

  it("elsewhere carries on after sleep, unless another machine started meanwhile", async () => {
    const desktop = await start(pc, "pc-1");
    await desktop.pass(SLEEP_GAP_MS);
    expect(desktop.onStandDown).not.toHaveBeenCalled();
    await start(mac, "mac-1");
    await desktop.pass(SLEEP_GAP_MS);
    expect(desktop.onStandDown).toHaveBeenCalledOnce();
  });

  it("keeps running when it can't write the control folder", async () => {
    const only = await start(join(pc, "missing"), "pc-1");
    await start(mac, "mac-1");
    await only.pass(TICK_MS, 4);
    expect(only.onStandDown).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalled();
  });
});
