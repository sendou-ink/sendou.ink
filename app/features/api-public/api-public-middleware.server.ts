import type { StartMiddleware } from "@solidjs/vite-plugin";
import { apiAuthMiddleware } from "./api-auth-middleware.server";
import { apiCorsMiddleware } from "./api-cors-middleware.server";

/** The `middleware` every route file of the public API exports. */
export const publicApiMiddleware: StartMiddleware[] = [
	apiCorsMiddleware,
	apiAuthMiddleware,
];
