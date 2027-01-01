/**
 * Runs in the browser before hydration: request headers and retries for same-origin fetches, server function
 * arguments that are more than plain JSON, the timezone cookie, the service worker, and the date-fns locale the
 * server rendered with (translations are compiled into the client, see `vite-i18n-plugin.ts`).
 */
import { enableRichArguments } from "@solidjs/web/server-functions/rich-args";
import * as ConsoleCapture from "~/features/dev-tools/core/ConsoleCapture";
import type { LanguageCode } from "~/modules/i18n/config";
import { sendPagePathWithServerFunctionCalls } from "~/modules/server-functions/page-path";
import { readServerFunctionsByBuild } from "~/modules/server-functions/reads-by-build";
import { writeViewerTimezoneCookie } from "./features/timezone/timezone-cookie";
import { loadDateFnsLocale } from "./utils/dates";
import { logger } from "./utils/logger";
import { getSessionId } from "./utils/session-id";

const FETCH_RETRY_DELAYS_MS = [0, 5000, 15000];
/** avoids a thundering herd against a struggling server */
const FETCH_RETRY_JITTER_MS = 1000;

const waitingRetries = new Set<() => void>();

// before hydration so the dev toolbar sees hydration mismatches too
if (import.meta.env.DEV) ConsoleCapture.install();

void writeViewerTimezoneCookie();
sendPagePathWithServerFunctionCalls();
readServerFunctionsByBuild();
enableRichArguments();

const originalFetch = window.fetch;
window.fetch = (input, init) => {
	const url =
		typeof input === "string"
			? input
			: input instanceof URL
				? input.href
				: input.url;
	const isSameOrigin =
		url.startsWith("/") ||
		new URL(url, window.location.origin).origin === window.location.origin;

	if (!isSameOrigin) {
		return originalFetch(input, init);
	}

	const sessionId = getSessionId();
	const headers = new Headers(
		init?.headers ?? (input instanceof Request ? input.headers : undefined),
	);
	headers.set("Sendou-Session-Id", sessionId);

	return fetchWithRetry(input, { ...init, headers });
};

const isRetryableMethod = (method: string) => {
	const normalized = method.toUpperCase();
	return normalized === "GET" || normalized === "HEAD";
};

/** Waits for `ms`, cut short once the server is reached again: a page change waits for the retries of a refresh too. */
const waitBeforeRetry = (ms: number) =>
	new Promise<void>((resolve) => {
		const timeout = setTimeout(retry, ms);
		waitingRetries.add(retry);

		function retry() {
			clearTimeout(timeout);
			waitingRetries.delete(retry);
			resolve();
		}
	});

const retryWaiting = () => {
	for (const retry of waitingRetries) retry();
};
window.addEventListener("online", retryWaiting);

async function fetchWithRetry(
	input: RequestInfo | URL,
	init: RequestInit,
): Promise<Response> {
	const method =
		init.method ?? (input instanceof Request ? input.method : "GET");

	if (!isRetryableMethod(method)) {
		return originalFetch(input, init);
	}

	let lastError: unknown;
	for (let attempt = 0; attempt <= FETCH_RETRY_DELAYS_MS.length; attempt++) {
		if (attempt > 0) {
			await waitBeforeRetry(
				FETCH_RETRY_DELAYS_MS[attempt - 1] +
					Math.random() * FETCH_RETRY_JITTER_MS,
			);
		}

		try {
			const response = await originalFetch(input, init);

			if (response.status >= 500 && attempt < FETCH_RETRY_DELAYS_MS.length) {
				continue;
			}

			retryWaiting();

			return response;
		} catch (error) {
			// a cancelled request (e.g. a superseded navigation) must fail fast, not retry
			if (
				init.signal?.aborted ||
				(error instanceof DOMException && error.name === "AbortError")
			) {
				throw error;
			}

			lastError = error;
			if (attempt === FETCH_RETRY_DELAYS_MS.length) {
				throw error;
			}
		}
	}

	throw lastError;
}

if ("serviceWorker" in navigator) {
	window.addEventListener("load", () => {
		void navigator.serviceWorker.register("/sw-2.js");
	});
}

// the server rendered with the page language's date-fns locale, so cache it before hydration
try {
	await loadDateFnsLocale(document.documentElement.lang as LanguageCode);
} catch (error) {
	logger.error(error);
}
