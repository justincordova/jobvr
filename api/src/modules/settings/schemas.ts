import { z } from "@hono/zod-openapi";
import { SettingsPatchSchema, SettingsSchema } from "@jobvr/core";
import { envelope, isoNullable } from "@/lib/routes";

export const SourceHealthSchema = z.object({
  source: z.string(),
  label: z.string(),
  lastAttemptAt: isoNullable,
  lastSuccessAt: isoNullable,
  consecutiveFailures: z.number().int(),
  lastError: z.string().nullable(),
});

export const SourceInfoSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["ats", "aggregator"]),
});

export const SettingsPayload = z
  .object({
    settings: SettingsSchema,
    lastPollAt: isoNullable,
    /** When the last poll finished and was saved; the web app refetches jobs when it moves. */
    lastPollOkAt: isoNullable,
    lastPushAt: isoNullable,
    lastVisitAt: isoNullable,
    /** Recorded by the PC's backup service; both null where none runs. */
    backup: z.object({ lastBackupAt: isoNullable, problem: z.string().nullable() }),
    /** ATS sources whose every board failed in the latest polls. */
    sourceOutages: z.array(
      z.object({
        source: z.string(),
        label: z.string(),
        since: z.string(),
        lastSeenAt: z.string(),
        error: z.string(),
        boards: z.number().int(),
      }),
    ),
    sourceHealth: z.array(SourceHealthSchema),
    sources: z.array(SourceInfoSchema),
    /** The AI model that rates new companies' tiers; null when OPENAI_API_KEY is unset. */
    tierModel: z.string().nullable(),
  })
  .openapi("SettingsPayload");

export const SettingsResponse = envelope(SettingsPayload);

export const SettingsPatchBody = SettingsPatchSchema.extend({
  /**
   * Optional: each changed setting as the client last read it. If one has changed
   * since (saved from another device), the update is refused (409) instead of
   * overwriting that change.
   */
  expected: z.record(z.string(), z.unknown()).optional(),
})
  .refine((b) => Object.keys(b).some((k) => k !== "expected"), {
    error: "Provide at least one setting to update",
  })
  .openapi("SettingsPatch");
