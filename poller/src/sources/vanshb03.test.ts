import { parseAtsUrl, SchemaDriftError } from "@jobvr/core";
import { fakeHttp } from "@jobvr/core/testing";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/vanshb03.json" with { type: "json" };
import { adapters } from "./index";
import { VANSHB03_URL, vanshb03, withoutListTag } from "./vanshb03";

const ok = (data: unknown) => ({ status: "ok" as const, etag: 'W/"vb1"', data });

describe("vanshb03 adapter", () => {
  it("maps listings and detects date precision", async () => {
    const { http } = fakeHttp({ [VANSHB03_URL]: ok(fixture) });
    const res = await vanshb03.fetch({ http });
    if (res.status !== "ok") throw new Error("expected ok");
    expect(res.invalidCount).toBe(1);
    expect(res.jobs).toHaveLength(fixture.length - 1);
    const [instant, , day] = res.jobs;
    expect(instant).toMatchObject({
      source: "vanshb03",
      sourceJobId: "b4b15e67-da51-4548-a797-891c5fc08537",
      companyName: "tastytrade",
      title: "Junior Software Engineer",
      locations: ["Chicago, IL"],
      url: "https://go.vansh.nyc/26R",
      postedAtPrecision: "instant",
      meta: { active: true, visible: true },
    });
    expect(instant?.postedAt).toEqual(new Date(1797881674 * 1000));
    expect(day?.postedAtPrecision).toBe("day");
    expect(res.jobs.find((j) => j.meta?.active === false)).toBeDefined();
  });

  it("drops the list's own title tag", async () => {
    const { http } = fakeHttp({ [VANSHB03_URL]: ok(fixture) });
    const res = await vanshb03.fetch({ http });
    if (res.status !== "ok") throw new Error("expected ok");
    expect(res.jobs.map((j) => j.title)).toContain("Software Engineer New Grad - Software");
    expect(res.jobs.map((j) => j.title)).toContain("Consultant, Technology");
    expect(withoutListTag("New Grad: Software Engineer")).toBe("Software Engineer");
    expect(withoutListTag("Software Engineer, New Grad")).toBe("Software Engineer, New Grad");
    expect(withoutListTag("AI & ML Engineer (Master's)")).toBe("AI & ML Engineer (Master's)");
  });

  it("returns not_modified on 304", async () => {
    const { http, calls } = fakeHttp({ [VANSHB03_URL]: { status: "not_modified" } });
    expect(await vanshb03.fetch({ http, etag: 'W/"vb1"' })).toEqual({ status: "not_modified" });
    expect(calls[0]?.etag).toBe('W/"vb1"');
  });

  it("rejects a response that is mostly invalid", async () => {
    const { http } = fakeHttp({ [VANSHB03_URL]: ok([{ id: 1 }, { id: 2 }, fixture[0]]) });
    await expect(vanshb03.fetch({ http })).rejects.toBeInstanceOf(SchemaDriftError);
  });

  it("marks its redirect links as indirect, so no ATS id is read from them", async () => {
    expect(vanshb03.indirectLinks).toBe(true);
    expect(parseAtsUrl(adapters, "https://go.vansh.nyc/26R")).toBeNull();
  });
});
