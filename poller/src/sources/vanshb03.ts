import type { SourceAdapter } from "@jobvr/core";
import { validateItems } from "@jobvr/core";
import { z } from "zod";

export const VANSHB03_URL =
  "https://raw.githubusercontent.com/vanshb03/New-Grad-2027/dev/.github/scripts/listings.json";

const RawListing = z.object({
  id: z.string(),
  company_name: z.string(),
  title: z.string(),
  url: z.string(),
  locations: z.array(z.string()).nullish(),
  active: z.boolean(),
  is_visible: z.boolean(),
  /** Epoch seconds; exact midnight UTC means the source only knew the day. */
  date_posted: z.number().int().positive(),
});

/** "New Grad 2027: Software Engineer" → "Software Engineer": the list adds the tag, so other lists' copies don't have it. */
export const withoutListTag = (title: string): string =>
  title.replace(/^\s*new grad(?:\s+\d{4})?\s*:\s*/i, "").trim();

export const vanshb03: SourceAdapter = {
  id: "vanshb03",
  label: "vanshb03",
  kind: "aggregator",
  idPrefix: "vb",
  concurrency: 1,
  // Every link is a go.vansh.nyc redirect: another list's direct link replaces it
  indirectLinks: true,

  async fetch(ctx) {
    const res = await ctx.http.getJson(VANSHB03_URL, { etag: ctx.etag, signal: ctx.signal });
    if (res.status === "not_modified") return res;
    const items = z.array(z.unknown()).parse(res.data);
    const { jobs, invalidCount, invalidIds } = validateItems(
      "vanshb03",
      items,
      RawListing,
      (l) => ({
        source: "vanshb03",
        sourceJobId: l.id,
        companyName: l.company_name.trim(),
        title: withoutListTag(l.title),
        locations: l.locations ?? [],
        url: l.url,
        postedAt: new Date(l.date_posted * 1000),
        postedAtPrecision: l.date_posted % 86_400 === 0 ? "day" : "instant",
        meta: { active: l.active, visible: l.is_visible },
      }),
    );
    return { status: "ok", etag: res.etag, jobs, invalidCount, invalidIds };
  },
};
