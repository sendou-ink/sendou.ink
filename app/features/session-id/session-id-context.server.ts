import { AsyncLocalStorage } from "node:async_hooks";

interface SessionIdContext {
	sessionId: string | undefined;
}

export const sessionIdAsyncLocalStorage =
	new AsyncLocalStorage<SessionIdContext>();

/** The per-tab id (`getSessionId` of `~/utils/session-id`) of the browser tab that sent the current request, if it sent one. */
export function currentSessionId(): string | undefined {
	return sessionIdAsyncLocalStorage.getStore()?.sessionId;
}

declare global {
	var __getServerSessionId: (() => string | undefined) | undefined;
}

globalThis.__getServerSessionId = currentSessionId;
