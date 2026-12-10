import { z } from "zod";
import {
  DAY_MS,
  ENTRY_LEVEL_STORE_DAYS,
  LEGACY_TIERS,
  RETENTION_MARGIN_DAYS,
  TIER_FILTERS,
} from "./constants";
import { tokenize } from "./normalize";

export const REMOTE_US_LABEL = "Remote-US";

// Matching reads words: "++" would pass a length check and never match anything
const keyword = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine((k) => tokenize(k).length > 0, { error: "Use letters or digits" });
/** A keyword list, each word once whatever its case. */
const keywords = () => z.array(keyword);
const unique = (list: string[]) => {
  const seen = new Set<string>();
  return list.filter((k) => {
    const key = tokenize(k).join(" ");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
/** The scheduler ticks every 5 minutes, so that's the cadence anything else becomes. */
const minutes = z
  .number()
  .int()
  .min(5)
  .max(1440)
  .transform((m) => Math.ceil(m / 5) * 5);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Use HH:MM (24 h)" });

export const NamedLocationSchema = z
  .object({
    label: z.string().trim().min(1).max(50),
    aliases: z.array(keyword).max(50),
    enabled: z.boolean(),
    builtin: z.literal("remote_us").optional(),
  })
  .refine((loc) => (loc.builtin ? loc.aliases.length === 0 : loc.aliases.length > 0), {
    error: "Alias locations need at least one alias; the built-in Remote-US entry has none",
  });

export type NamedLocation = z.infer<typeof NamedLocationSchema>;

const fields = {
  locations: z
    .array(NamedLocationSchema)
    .max(30)
    .superRefine((locs, ctx) => {
      const labels = locs.map((l) => l.label.toLowerCase());
      if (new Set(labels).size !== labels.length) {
        ctx.addIssue({ code: "custom", message: "Location labels must be unique" });
      }
      if (!locs.some((l) => l.enabled)) {
        ctx.addIssue({ code: "custom", message: "Enable at least one location" });
      }
      const builtins = locs.filter((l) => l.builtin === "remote_us");
      if (builtins.length !== 1 || builtins[0]?.label !== REMOTE_US_LABEL) {
        ctx.addIssue({
          code: "custom",
          message: `The built-in ${REMOTE_US_LABEL} location can't be renamed or removed`,
        });
      }
    }),
  // None would empty the feed and stop every board's checks
  tiersToTrack: z
    .array(z.enum(TIER_FILTERS))
    .min(1, { error: "Track at least one tier" })
    .transform((t) => [...new Set(t)]),
  /** Feed and pushes: only titles that say entry level, plus everything on the new-grad lists. */
  entryLevelOnly: z.boolean(),
  roleKeywords: keywords().min(1).max(100).transform(unique),
  levelKeywords: keywords().min(1).max(100).transform(unique),
  excludeKeywords: keywords().max(100).transform(unique),
  applyLevelToSimplify: z.boolean(),
  /** Off: plain titles like "Software Engineer" count; only seniority is excluded. */
  requireLevelOnBoards: z.boolean(),
  simplifyCategories: keywords().max(50).transform(unique),
  /** Hide board jobs whose description asks for this many years or more; 0 = off. */
  experienceCutoffYears: z.number().int().min(0).max(20),
  /** The poller stores jobs posted within this many days (the store window). */
  storeWindowDays: z.number().int().min(7).max(120),
  maxJobAgeHours: z.number().int().min(1).max(168),
  pollEveryMinutes: minutes,
  pushEveryMinutes: minutes,
  quietHours: z.object({ start: hhmm, end: hhmm }),
  minSalaryUsd: z.number().int().min(0),
  /** Validated against the source registry by the API. */
  /** Sources turned off. Stored as the off list so a source added later starts on. */
  disabledSources: z.array(z.string().min(1)).transform((s) => [...new Set(s)]),
  showSimplifyJobs: z.boolean(),
  suggestCompanies: z.boolean(),
};

/** Full settings document (every field required). */
export const SettingsSchema = z.object(fields);

export type Settings = z.output<typeof SettingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  locations: [
    {
      label: "NJ",
      aliases: ["nj", "new jersey", "jersey city", "hoboken", "newark", "princeton"],
      enabled: true,
    },
    {
      label: "PA",
      aliases: ["pa", "pennsylvania", "philadelphia", "philly", "pittsburgh"],
      enabled: true,
    },
    {
      label: "NYC",
      aliases: ["nyc", "new york", "brooklyn", "manhattan", "queens", "bronx", "long island city"],
      enabled: true,
    },
    { label: REMOTE_US_LABEL, aliases: [], enabled: true, builtin: "remote_us" },
  ],
  tiersToTrack: ["S", "A", "B", "C", "D", "Unlisted"],
  entryLevelOnly: false,
  roleKeywords: [
    "software",
    "developer",
    "swe",
    "sde",
    "programmer",
    "full stack",
    "fullstack",
    "backend",
    "back end",
    "frontend",
    "front end",
    "web engineer",
    "mobile engineer",
    "ios",
    "android",
    "product engineer",
    "platform engineer",
    "infrastructure engineer",
    "forward deployed engineer",
    "fde",
    "devops",
    "site reliability",
    "sre",
    "machine learning",
    "ml engineer",
    "ai engineer",
    "applied ai",
    "data engineer",
    "research engineer",
    "cloud engineer",
    "automation engineer",
    "founding engineer",
    "member of technical staff",
    "application development",
    "applications development",
  ],
  levelKeywords: [
    "new grad",
    "new graduate",
    "graduate",
    "grad",
    "entry",
    "junior",
    "jr",
    "early career",
    "early talent",
    "emerging talent",
    "university",
    "college",
    "campus",
    "associate",
    "rotational",
    "apprentice",
    "apprenticeship",
    "residency",
    "development program",
    "2026",
    "2027",
  ],
  excludeKeywords: [
    "senior",
    "sr",
    "staff",
    "principal",
    "lead",
    "manager",
    "director",
    "head",
    "vp",
    "vice president",
    "architect",
    "distinguished",
    "intern",
    "internship",
    "co op",
    "postdoc",
    "postdoctoral",
    "scientist",
    "researcher",
    "mid level",
    "intermediate",
    "fellow",
    // Not a full-time role
    "part time",
    "temporary",
    "seasonal",
    "fixed term",
    "contract to hire",
    // Not engineering, even with a role keyword ("Campus Recruiter, Machine Learning")
    "recruiter",
    "designer",
    "educator",
    "writer",
    // Media jobs at sites named for a platform ("Android Police - News Editor")
    "news editor",
    "editorial",
    "journalist",
    // "Developer Field Marketer"
    "marketer",
    "executive assistant",
    "technical support",
    "freelance",
    "industrial placement",
    "phd",
    "customer support",
    "gtm",
    "go to market",
    // "developer" outside software
    "curriculum",
    "instructional",
    "business developer",
    "business development",
    "developer advocate",
    "developer relations",
    "content developer",
  ],
  applyLevelToSimplify: false,
  requireLevelOnBoards: false,
  simplifyCategories: ["Software", "Software Engineering"],
  experienceCutoffYears: 3,
  storeWindowDays: 30,
  maxJobAgeHours: 24,
  // A full poll takes seconds; 10 min is ~390 requests/h across all boards, polite for public APIs
  pollEveryMinutes: 10,
  pushEveryMinutes: 30,
  quietHours: { start: "23:00", end: "07:00" },
  minSalaryUsd: 0,
  disabledSources: [],
  showSimplifyJobs: true,
  suggestCompanies: true,
};

/** PATCH body: any subset of fields, each replaced wholesale. */
export const SettingsPatchSchema = z.object(fields).partial();
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>;

const LEGACY_SOURCES = ["greenhouse", "lever", "ashby", "simplify"];
const KEYWORD_LISTS = ["roleKeywords", "levelKeywords", "excludeKeywords", "simplifyCategories"];

/**
 * Parse stored settings JSON. Missing or invalid fields fall back to their
 * defaults, so adding a setting never needs a migration.
 */
export const parseStoredSettings = (data: unknown): Settings => {
  const raw = { ...(data && typeof data === "object" ? data : {}) } as Record<string, unknown>;
  const out = structuredClone(DEFAULT_SETTINGS) as Record<string, unknown>;
  // Before Nov 2026 the on list was stored; every source then was one of these four
  if (!("disabledSources" in raw) && Array.isArray(raw.enabledSources)) {
    const on = new Set(raw.enabledSources);
    out.disabledSources = LEGACY_SOURCES.filter((s) => !on.has(s));
  }
  // Before the letter tiers: Mid, Startup and Corporate
  if (Array.isArray(raw.tiersToTrack)) {
    raw.tiersToTrack = [
      ...new Set(raw.tiersToTrack.map((t) => (typeof t === "string" ? (LEGACY_TIERS[t] ?? t) : t))),
    ];
  }
  // A word stored before a rule tightened is dropped, not the whole list with it
  for (const key of KEYWORD_LISTS) {
    const list = raw[key];
    if (Array.isArray(list)) raw[key] = list.filter((k) => keyword.safeParse(k).success);
  }
  if (Array.isArray(raw.locations)) {
    raw.locations = raw.locations.map((loc) =>
      loc && typeof loc === "object" && Array.isArray(loc.aliases)
        ? { ...loc, aliases: loc.aliases.filter((a: unknown) => keyword.safeParse(a).success) }
        : loc,
    );
  }
  for (const [key, schema] of Object.entries(fields)) {
    if (!(key in raw)) continue;
    const parsed = schema.safeParse(raw[key]);
    if (parsed.success) out[key] = parsed.data;
  }
  return out as Settings;
};

/** How far back the poller stores jobs. */
export const storeWindowMs = (s: Pick<Settings, "storeWindowDays">) => s.storeWindowDays * DAY_MS;

/**
 * The oldest job the poller can store: the store window, or the longer
 * window for explicit entry-level board roles. Also the in-memory dedupe and
 * closure window.
 */
export const maxStoreWindowMs = (s: Pick<Settings, "storeWindowDays">) =>
  Math.max(s.storeWindowDays, ENTRY_LEVEL_STORE_DAYS) * DAY_MS;

/** new/hidden jobs older than this are deleted by cleanup (past anything still storable). */
export const retentionMs = (s: Pick<Settings, "storeWindowDays">) =>
  maxStoreWindowMs(s) + RETENTION_MARGIN_DAYS * DAY_MS;
