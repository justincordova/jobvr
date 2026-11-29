import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { auth } from "@/middleware/auth";

const app = (allowed: string[]) =>
  new Hono()
    .use(auth(allowed))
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
});
