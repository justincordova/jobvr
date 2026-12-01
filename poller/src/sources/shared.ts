import { HttpError, type ProbeCtx } from "@jobvr/core";

/** Location appended by adapters to remote US jobs (matched by the Remote-US rule). */
export const REMOTE_US = "Remote - US";

const US_NAMES = new Set(["usa", "us", "united states", "united states of america"]);

/** A board's country ("US", "usa", "United States") is the US. */
export const isUsCountry = (country: string): boolean => US_NAMES.has(country.trim().toLowerCase());

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/**
 * A bare "Remote" on a posting whose country is known and isn't the US, named
 * for that country ("Remote - Canada"): read alone, "Remote" counts as the US.
 * A code becomes its name, so "CA" isn't read as California.
 */
export const remoteAbroad = (locations: readonly string[], country: string): string[] => {
  let name = country.trim();
  if (/^[a-z]{2}$/i.test(name)) {
    try {
      name = regionNames.of(name.toUpperCase()) ?? name;
    } catch {
      // Not a region code: keep it as written
    }
  }
  return locations.map((l) => (/^\s*remote\s*$/i.test(l) ? `Remote - ${name}` : l));
};

/**
 * A URL path segment decoded, or null when it's malformed ("acme%E0" would throw)
 * or would leave its path segment in an API URL ("%2E%2E", "a%2Fb").
 */
export const decodeSlug = (segment: string): string | null => {
  try {
    const slug = decodeURIComponent(segment);
    return slug === "." || slug === ".." || /[/\\]/.test(slug) ? null : slug;
  } catch {
    return null;
  }
};

/**
 * The board slug in a board or job link on one of `hosts` (the first path
 * segment, as in `jobs.lever.co/acme` or `jobs.lever.co/acme/<id>`), or null.
 */
export const boardSlugOn = (raw: string, hosts: ReadonlySet<string>): string | null => {
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (!hosts.has(url.hostname.toLowerCase())) return null;
  const [first] = url.pathname.split("/").filter(Boolean);
  return first && first !== "embed" ? decodeSlug(first) : null;
};

/** A query parameter decoded like a path segment (so "acme%E0" is null, not "acme\uFFFD"). */
export const querySlug = (url: URL, name: string): string | null => {
  const pair = url.search
    .slice(1)
    .split("&")
    .find((p) => p.startsWith(`${name}=`));
  const value = pair?.slice(name.length + 1);
  return value ? decodeSlug(value) : null;
};

/**
 * GET a whole board to see that it exists and count its jobs (adding, healing
 * and auto-adding companies): 404 means "no board with that slug". It keeps
 * the default timeout: a name lookup probes many guesses.
 */
export const probeBoard = async (
  url: string,
  ctx: ProbeCtx,
  count: (data: unknown) => number,
): Promise<{ found: boolean; jobCount: number }> => {
  try {
    const res = await ctx.http.getJson(url, { signal: ctx.signal });
    return { found: true, jobCount: res.status === "ok" ? count(res.data) : 0 };
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return { found: false, jobCount: 0 };
    throw err;
  }
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "'",
  lsquo: "'",
  ndash: "-",
  mdash: "-",
};

const decodeEntities = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const n = code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
  });

/** Plain text from an HTML fragment (entities may be escaped once more, as Greenhouse does). */
export const htmlToText = (html: string): string =>
  decodeEntities(
    decodeEntities(html)
      .replace(/<(br|\/p|\/li|\/h\d|\/div)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
