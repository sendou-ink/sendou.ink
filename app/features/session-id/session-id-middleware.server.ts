import type { StartMiddleware } from "@solidjs/vite-plugin";
import { sessionIdAsyncLocalStorage } from "./session-id-context.server";

export const sessionIdMiddleware: StartMiddleware = async (
	{ request },
	next,
) => {
	const sessionId = request.headers.get("Sendou-Session-Id") ?? undefined;

	return sessionIdAsyncLocalStorage.run({ sessionId }, () => next());
};
