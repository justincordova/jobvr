import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { auth } from "@/middleware/auth";

const app = (allowed: string[], localWrites = false) =>
  new Hono()
    .use(auth(allowed, localWrites))
    .get("/x", (c) => c.text("read"))
    .patch("/x", (c) => c.text("written"));

const as = (login?: string) =>
  login ? { headers: { "Tailscale-User-Login": login } } : { headers: {} };

describe("auth", () => {
  it("lets every device write when no owner is set", async () => {
    expect((await app([]).request("/x", { method: "PATCH" })).status).toBe(200);
  });

  it("lets only the owner write, and anyone read", async () => {
    const owned = app(["justin@example.com"]);
    const patch = (login?: string) => owned.request("/x", { method: "PATCH", ...as(login) });
    expect((await patch("Justin@Example.com")).status).toBe(200);
    expect((await patch("guest@example.com")).status).toBe(403);
    // A tagged device has no person behind it
    expect((await patch()).status).toBe(403);
    expect((await owned.request("/x", as("guest@example.com"))).status).toBe(200);
  });

  it("lets the host's own browser write only when local writes are on", async () => {
    const patch = async (localWrites: boolean, headers: Record<string, string>) =>
      (await app(["justin@example.com"], localWrites).request("/x", { method: "PATCH", headers }))
        .status;
    expect(await patch(true, { host: "localhost:3000" })).toBe(200);
    expect(await patch(false, { host: "localhost:3000" })).toBe(403);
    // Through Tailscale, whatever Host the device claims
    const forwarded = { host: "localhost:3000", "x-forwarded-for": "100.64.0.7" };
    expect(await patch(true, forwarded)).toBe(403);
    // Another site's domain pointed at 127.0.0.1
    expect(await patch(true, { host: "evil.example:3000" })).toBe(403);
  });
});
