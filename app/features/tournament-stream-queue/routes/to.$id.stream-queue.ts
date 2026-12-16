import type { MiddlewareFunction } from "~/utils/http";
import { submitterPageContextMiddleware } from "~/utils/request-context-middleware.server";

export { action } from "../actions/to.$id.stream-queue.server";
export { loader } from "../loaders/to.$id.stream-queue.server";

// the mutations are posted here from the stream page, the match page and the broadcast dashboard
export const middleware: MiddlewareFunction[] = [
	submitterPageContextMiddleware((params) => `/to/${params.id}/admin/stream`),
];
