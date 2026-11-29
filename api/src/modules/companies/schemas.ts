import { z } from "@hono/zod-openapi";
import { COMPANY_STATUSES, TIER_SOURCES, TIERS } from "@jobvr/core";
import { envelope, isoNullable } from "@/lib/routes";

const text = (max: number) => z.string().trim().max(max).nullish();
/**
 * A board slug becomes one path segment of the ATS's API URL: "." or ".." or a slash
 * would point it at another path. Spaces and the like are fine ("PAR Technology").
 */
const slug = text(200).refine((s) => !s || (s !== "." && s !== ".." && !/[/\\]/.test(s)), {
  error: "A board slug can't be . or .. or contain a slash",
});

export const CompanyHealthSchema = z.object({
  lastAttemptAt: isoNullable,
  lastSuccessAt: isoNullable,
  consecutiveFailures: z.number().int(),
  lastError: z.string().nullable(),
});

export const CompanySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    city: z.string().nullable(),
    state: z.string().nullable(),
    tier: z.enum(TIERS),
    /** seed (the starter list), auto (the AI rater), manual (picked by you), pending (not rated yet). */
    tierSource: z.enum(TIER_SOURCES),
    /** Why it has this tier, when the AI rater set it. */
    tierReason: z.string().nullable(),
    track: z.boolean(),
    ats: z.string(),
    slug: z.string().nullable(),
    careersUrl: z.string().nullable(),
    notes: z.string().nullable(),
    status: z.enum(COMPANY_STATUSES),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    health: CompanyHealthSchema.nullable(),
    /** Matching roles stored for it: posted in the last 30 days, and the newest one's date. */
    stats: z.object({ roles30d: z.number().int(), lastRoleAt: isoNullable }),
  })
  .openapi("Company");

export const CompanyResponse = envelope(CompanySchema);
export const CompanyListResponse = envelope(z.array(CompanySchema));

export const CreateCompanyBody = z
  .object({
    name: z.string().trim().min(1).max(200),
    city: text(200),
    state: text(100),
    tier: z.enum(TIERS),
    /** Defaults to true when the company can be polled (a supported ATS and a slug). */
    track: z.boolean().optional(),
    /** A registered ATS adapter id, or "other". */
    ats: z.string().min(1).openapi({ example: "greenhouse" }),
    slug,
    careersUrl: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .nullish(),
    notes: text(5000),
    /** Defaults to manual_only for "other", else ok. */
    status: z.enum(COMPANY_STATUSES).optional(),
  })
  .openapi("CreateCompanyBody");

export const UpdateCompanyBody = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    city: text(200),
    state: text(100),
    tier: z.enum(TIERS).optional(),
    track: z.boolean().optional(),
    ats: z.string().min(1).optional(),
    slug,
    careersUrl: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .nullish(),
    notes: text(5000),
    status: z.enum(COMPANY_STATUSES).optional(),
    /** Hand the tier back to jobvr: the AI rater rates it again (when configured). */
    autoTier: z.literal(true).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { error: "Provide at least one field to update" })
  .refine((b) => !(b.autoTier && b.tier), { error: "Pick a tier or autoTier, not both" })
  .openapi("UpdateCompanyBody");

export const AddCompanyBody = z
  .object({
    /** A careers or job-board link, or the company's name. */
    query: z.string().trim().min(1).max(300).openapi({ example: "https://jobs.lever.co/acme" }),
  })
  .openapi("AddCompanyBody");

export const CompanyParams = z.object({
  id: z.uuid().openapi({ param: { name: "id", in: "path" } }),
});
