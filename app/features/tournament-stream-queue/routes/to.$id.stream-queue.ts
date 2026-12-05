import { submitterPageContextMiddleware } from "~/utils/request-context-middleware.server";
import type { Route } from "./+types/to.$id.stream-queue";

export { action } from "../actions/to.$id.stream-queue.server";
export { loader } from "../loaders/to.$id.stream-queue.server";

// the mutations are posted here from the stream page, the match page and the broadcast dashboard
export const middleware: Route.MiddlewareFunction[] = [
	submitterPageContextMiddleware((params) => `/to/${params.id}/admin/stream`),
];
