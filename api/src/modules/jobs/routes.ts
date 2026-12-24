import { createRoute } from "@hono/zod-openapi";
import {
  bodyErrors,
  commonErrors,
  conflict,
  json,
  NullResponse,
  notFound,
  validationError,
  writeErrors,
} from "@/lib/routes";
import {
  AddJobBody,
  AddJobResponse,
  HideJobsBody,
  HideJobsResponse,
  JobDetailsResponse,
  JobListQuery,
  JobListResponse,
  JobParams,
  JobStateBody,
  PostingsResponse,
} from "./schemas";

const tags = ["jobs"];

export const list = createRoute({
  operationId: "listJobs",
  method: "get",
  path: "/",
  tags,
  summary: "List jobs for a view, filtered",
  request: { query: JobListQuery },
  responses: {
    200: json(JobListResponse, "Jobs, newest first"),
    400: validationError,
    ...commonErrors,
  },
});

export const postings = createRoute({
  operationId: "listPostings",
  method: "get",
  path: "/postings",
  tags,
  summary: "Roles posted per day over the last two weeks",
  responses: {
    200: json(PostingsResponse, "Counts by Eastern day, oldest first"),
    ...commonErrors,
  },
});

export const visit = createRoute({
  operationId: "markVisit",
  method: "post",
  path: "/visit",
  tags,
  summary: "Record a feed visit (for 'new since last visit')",
  responses: {
    200: json(NullResponse, "Visit recorded"),
    ...writeErrors,
    ...commonErrors,
  },
});

export const add = createRoute({
  operationId: "addAppliedJob",
  method: "post",
  path: "/add",
  tags,
  summary: "Add a job you applied to from its link",
  request: { body: { ...json(AddJobBody, "The job's link"), required: true } },
  responses: {
    200: json(AddJobResponse, "What was added or marked"),
    400: validationError,
    409: conflict,
    ...bodyErrors,
    ...writeErrors,
    ...commonErrors,
  },
});

export const hide = createRoute({
  operationId: "hideJobs",
  method: "post",
  path: "/hide",
  tags,
  summary: "Hide many jobs at once, or put them back",
  request: { body: { ...json(HideJobsBody, "Which jobs"), required: true } },
  responses: {
    200: json(HideJobsResponse, "The jobs that changed"),
    400: validationError,
    ...bodyErrors,
    ...writeErrors,
    ...commonErrors,
  },
});

export const details = createRoute({
  operationId: "getJobDetails",
  method: "get",
  path: "/{id}/details",
  tags,
  summary: "A job's description and the key lines to read before applying",
  request: { params: JobParams },
  responses: {
    200: json(JobDetailsResponse, "Description and key lines"),
    400: validationError,
    404: notFound,
    ...commonErrors,
  },
});

export const setState = createRoute({
  operationId: "setJobState",
  method: "patch",
  path: "/{id}",
  tags,
  summary: "Save, hide, mark applied, or reset a job",
  request: {
    params: JobParams,
    body: { ...json(JobStateBody, "New state"), required: true },
  },
  responses: {
    200: json(NullResponse, "State updated"),
    400: validationError,
    404: notFound,
    ...bodyErrors,
    ...writeErrors,
    ...commonErrors,
  },
});
