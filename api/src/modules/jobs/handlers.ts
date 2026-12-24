import type { RouteHandler } from "@hono/zod-openapi";
import {
  addAppliedJob,
  getJobDetails,
  listJobs,
  markVisit,
  postingsPerDay,
  setJobState,
  setJobsHidden,
} from "@jobvr/core";
import { env } from "@/config/env";
import type { AppBindings } from "@/lib/create-app";
import { logger } from "@/lib/logger";
import { isoOrNull } from "@/lib/routes";
import { ok } from "@/utils/response";
import type * as routes from "./routes";
import { toJobDto } from "./services";

/** How long adding a job tries to read its page, so the answer beats the request timeout. */
const READ_BUDGET_MS = env.REQUEST_TIMEOUT_MS - 10_000;

export const listHandler: RouteHandler<typeof routes.list, AppBindings> = async (c) => {
  const { database, registry, now } = c.var.deps;
  const result = await listJobs(database.db, registry, c.req.valid("query"), now());
  return ok(
    c,
    {
      jobs: result.jobs.map(toJobDto),
      total: result.total,
      lastVisitAt: result.lastVisitAt?.toISOString() ?? null,
      newSinceLastVisit: result.newSinceLastVisit,
      newJobs: result.newJobs.map(toJobDto),
    },
    { count: result.jobs.length },
  );
};

export const postingsHandler: RouteHandler<typeof routes.postings, AppBindings> = async (c) => {
  const { database, registry, now } = c.var.deps;
  return ok(c, { days: await postingsPerDay(database.db, registry, now()) });
};

export const visitHandler: RouteHandler<typeof routes.visit, AppBindings> = async (c) => {
  const { database, now } = c.var.deps;
  await markVisit(database.db, now());
  return ok(c, null);
};

export const addHandler: RouteHandler<typeof routes.add, AppBindings> = async (c) => {
  const { database, registry, http, now } = c.var.deps;
  const result = await addAppliedJob(c.req.valid("json"), {
    database,
    registry,
    http,
    logger,
    now: now(),
    signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(READ_BUDGET_MS)]),
  });
  return ok(
    c,
    result.outcome === "needs_details"
      ? { outcome: result.outcome, job: null, earlierAppliedAt: null }
      : { ...result, earlierAppliedAt: isoOrNull(result.earlierAppliedAt) },
  );
};

export const hideHandler: RouteHandler<typeof routes.hide, AppBindings> = async (c) => {
  const { database, now } = c.var.deps;
  const { ids, hidden } = c.req.valid("json");
  return ok(c, { ids: await setJobsHidden(database.db, ids, hidden, now()) });
};

export const setStateHandler: RouteHandler<typeof routes.setState, AppBindings> = async (c) => {
  const { database, now } = c.var.deps;
  await setJobState(database.db, c.req.valid("param").id, c.req.valid("json").state, now());
  return ok(c, null);
};

export const detailsHandler: RouteHandler<typeof routes.details, AppBindings> = async (c) => {
  const { database } = c.var.deps;
  return ok(c, await getJobDetails(database.db, c.req.valid("param").id));
};
