import type { MiddlewareHandler } from "hono";
import { env } from "@/config/env";
import { HTTP_STATUS } from "@/constants";
import { fail } from "@/utils/response";

const READS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Auth port. With AUTH_MODE=none the tailnet is the auth boundary and every
 * request passes; a Cognito JWT check slots in here on AWS.
 *
 * With ALLOWED_TAILNET_USERS set, only those people can write: Tailscale Serve
 * puts the requester's login in `Tailscale-User-Login` (and drops any the client
 * sent), and only Tailscale reaches the app. A device with no person behind it
 * (tagged) sends none and can only read.
 */
export const auth = (allowed: readonly string[] = env.ALLOWED_TAILNET_USERS): MiddlewareHandler => {
  switch (env.AUTH_MODE) {
    case "none":
      return async (c, next) => {
        if (allowed.length > 0 && !READS.has(c.req.method)) {
          const login = c.req.header("Tailscale-User-Login")?.trim().toLowerCase();
          if (!login || !allowed.includes(login)) {
            return fail(c, HTTP_STATUS.FORBIDDEN, "Only the owner can change jobvr");
          }
        }
        await next();
      };
  }
};
