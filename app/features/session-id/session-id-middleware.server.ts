import type { MiddlewareFunction } from "react-router";
import { sessionIdAsyncLocalStorage } from "./session-id-context.server";

export const sessionIdMiddleware: MiddlewareFunction<Response> = async (
	{ request },
	next,
) => {
	const sessionId = request.headers.get("Sendou-Session-Id") ?? undefined;

	return sessionIdAsyncLocalStorage.run({ sessionId }, () => next());
};
