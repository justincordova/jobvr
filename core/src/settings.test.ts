import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  parseStoredSettings,
  SettingsPatchSchema,
  SettingsSchema,
} from "./settings";

describe("settings", () => {
  it("defaults are valid", () => {
    expect(SettingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it("fills missing fields with defaults and drops invalid ones", () => {
    const parsed = parseStoredSettings({ maxJobAgeHours: 48, pollEveryMinutes: 1, unknown: 1 });
    expect(parsed.maxJobAgeHours).toBe(48);
    expect(parsed.pollEveryMinutes).toBe(DEFAULT_SETTINGS.pollEveryMinutes);
    expect(parsed).not.toHaveProperty("unknown");
    expect(parseStoredSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it("converts the old enabled-sources list, so a source added later starts on", () => {
    expect(
      parseStoredSettings({ enabledSources: ["greenhouse", "ashby", "simplify"] }).disabledSources,
    ).toEqual(["lever"]);
    expect(
      parseStoredSettings({ enabledSources: ["greenhouse"], disabledSources: [] }).disabledSources,
    ).toEqual([]);
  });

  it("reads tiers saved under their old names", () => {
    const stored = { tiersToTrack: ["S", "Mid", "Startup", "Corporate", "Unlisted"] };
    expect(parseStoredSettings(stored).tiersToTrack).toEqual(["S", "B", "C", "D", "Unlisted"]);
    expect(stored.tiersToTrack).toContain("Mid");
  });

  it("rejects duplicate labels, no enabled location, and a removed Remote-US entry", () => {
    const base = DEFAULT_SETTINGS.locations;
    const dup = [...base, { label: "nj", aliases: ["x"], enabled: true }];
    expect(SettingsPatchSchema.safeParse({ locations: dup }).success).toBe(false);
    const none = base.map((l) => ({ ...l, enabled: false }));
    expect(SettingsPatchSchema.safeParse({ locations: none }).success).toBe(false);
    const noRemote = base.filter((l) => !l.builtin);
    expect(SettingsPatchSchema.safeParse({ locations: noRemote }).success).toBe(false);
    const renamed = base.map((l) => (l.builtin ? { ...l, label: "Remote" } : l));
    expect(SettingsPatchSchema.safeParse({ locations: renamed }).success).toBe(false);
    const noAliases = [...base, { label: "Boston", aliases: [], enabled: true }];
    expect(SettingsPatchSchema.safeParse({ locations: noAliases }).success).toBe(false);
  });

  it("validates ranges and quiet hours", () => {
    expect(SettingsPatchSchema.safeParse({ maxJobAgeHours: 169 }).success).toBe(false);
    expect(SettingsPatchSchema.safeParse({ pushEveryMinutes: 4 }).success).toBe(false);
    expect(
      SettingsPatchSchema.safeParse({ quietHours: { start: "24:00", end: "07:00" } }).success,
    ).toBe(false);
    expect(SettingsPatchSchema.safeParse({ roleKeywords: [] }).success).toBe(false);
    expect(SettingsPatchSchema.safeParse({ excludeKeywords: [] }).success).toBe(true);
    // No tier would empty the feed and stop every board's checks
    expect(SettingsPatchSchema.safeParse({ tiersToTrack: [] }).success).toBe(false);
  });

  it("rejects keywords that can't match, and keeps each word once", () => {
    expect(SettingsPatchSchema.safeParse({ roleKeywords: ["++"] }).success).toBe(false);
    expect(
      SettingsPatchSchema.parse({ excludeKeywords: ["Senior", "senior", "co-op", "co op"] })
        .excludeKeywords,
    ).toEqual(["Senior", "co-op"]);
  });

  it("rounds poll and push intervals up to the scheduler's 5 minutes", () => {
    expect(SettingsPatchSchema.parse({ pollEveryMinutes: 7 }).pollEveryMinutes).toBe(10);
    expect(SettingsPatchSchema.parse({ pushEveryMinutes: 30 }).pushEveryMinutes).toBe(30);
  });

  it("drops a stored word that no longer passes, not the whole list", () => {
    const stored = parseStoredSettings({ excludeKeywords: ["senior", "++"] });
    expect(stored.excludeKeywords).toEqual(["senior"]);
  });
});
