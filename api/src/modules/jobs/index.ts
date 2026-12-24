import { createRouter } from "@/lib/create-app";
import * as handlers from "./handlers";
import * as routes from "./routes";

// Chained so the full route types flow into AppType for the RPC client.
const jobsRouter = createRouter()
  .openapi(routes.list, handlers.listHandler)
  .openapi(routes.postings, handlers.postingsHandler)
  .openapi(routes.visit, handlers.visitHandler)
  .openapi(routes.add, handlers.addHandler)
  .openapi(routes.hide, handlers.hideHandler)
  .openapi(routes.details, handlers.detailsHandler)
  .openapi(routes.setState, handlers.setStateHandler);

export default jobsRouter;
