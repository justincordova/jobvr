import type { MiddlewareHandler } from "hono";
import { env } from "@/config/env";
import { HTTP_STATUS } from "@/constants";
import { fail } from "@/utils/response";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Tailscale Serve always sets `X-Forwarded-For`, so a request without it came through
 * the port published on the host's loopback. The host name check keeps out a web page
 * whose own domain was pointed at 127.0.0.1 (DNS rebinding).
 */
const isLocal = (forwardedFor: string | undefined, host: string | undefined) =>
  forwardedFor === undefined && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host ?? "");

/**
 * Auth port. With AUTH_MODE=none the tailnet is the auth boundary and every
 * request passes; a Cognito JWT check slots in here on AWS.
 *
 * With ALLOWED_TAILNET_USERS set, only those people can write: Tailscale Serve
 * puts the requester's login in `Tailscale-User-Login` (and drops any the client
 * sent), and only Tailscale reaches the app. A device with no person behind it
 * (tagged) sends none and can only read.
 *
 * With `localWrites`, the host's own browser (http://localhost) can write too.
 */
export const auth = (
  allowed: readonly string[] = env.ALLOWED_TAILNET_USERS,
  localWrites: boolean = env.ALLOW_LOCAL_WRITES,
): MiddlewareHandler => {
  switch (env.AUTH_MODE) {
    case "none":
      return async (c, next) => {
        if (allowed.length > 0 && !READS.has(c.req.method)) {
          const login = c.req.header("Tailscale-User-Login")?.trim().toLowerCase();
          const local =
            localWrites && isLocal(c.req.header("x-forwarded-for"), c.req.header("host"));
          if (!local && (!login || !allowed.includes(login))) {
            return fail(c, HTTP_STATUS.FORBIDDEN, "Only the owner can change jobvr");
          }
        }
        await next();
      };
  }
};
