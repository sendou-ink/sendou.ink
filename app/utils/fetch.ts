import { logger } from "./logger";

const FAILED_MUTATION_MESSAGE =
	"Couldn't reach sendou.ink. Try again in a moment";

/** `fetch` that aborts after `timeout` ms, also honoring a caller supplied `init.signal`. */
export async function fetchWithTimeout(
	input: RequestInfo | URL,
	init?: RequestInit | undefined,
	timeout = 5000,
) {
	const timeoutSignal = AbortSignal.timeout(timeout);
	const signal = init?.signal
		? AbortSignal.any([init.signal, timeoutSignal])
		: timeoutSignal;

	try {
		return await fetch(input, { ...init, signal });
	} catch (error) {
		if (timeoutSignal.aborted) {
			logger.error("Fetch timed out");
		}
		throw error;
	}
}

/**
 * Sends a mutation without retrying it. A route action request (`.data`) that fails before reaching the app
 * (dropped connection, proxy 5xx during a deploy) resolves as a redirect back to `currentUrl` with an error
 * toast, so React Router keeps the page and its input mounted instead of rendering the error boundary.
 */
export async function fetchMutation(
	fetchImplementation: typeof fetch,
	input: RequestInfo | URL,
	init: RequestInit | undefined,
	currentUrl: URL,
) {
	if (!isRouteDataRequest(input, currentUrl)) {
		return fetchImplementation(input, init);
	}

	try {
		const response = await fetchImplementation(input, init);
		const isFromApp = response.headers.has("X-Remix-Response");
		if (response.status < 500 || isFromApp) return response;

		return failedMutationRedirect(currentUrl);
	} catch (error) {
		if (isAbort(error, input, init)) throw error;

		return failedMutationRedirect(currentUrl);
	}
}

function isRouteDataRequest(input: RequestInfo | URL, currentUrl: URL) {
	const url =
		typeof input === "string"
			? new URL(input, currentUrl)
			: input instanceof URL
				? input
				: new URL(input.url);

	return url.pathname.endsWith(".data");
}

function isAbort(
	error: unknown,
	input: RequestInfo | URL,
	init: RequestInit | undefined,
) {
	return (
		init?.signal?.aborted ||
		(input instanceof Request && input.signal.aborted) ||
		(error instanceof DOMException && error.name === "AbortError")
	);
}

/** What React Router's single fetch decodes as a redirect: the client side twin of `errorToast()`. */
function failedMutationRedirect(currentUrl: URL) {
	const searchParams = new URLSearchParams(currentUrl.search);
	searchParams.delete("__success");
	searchParams.set("__error", FAILED_MUTATION_MESSAGE);

	return new Response(null, {
		status: 204,
		headers: {
			"X-Remix-Redirect": `${currentUrl.pathname}?${searchParams}`,
			"X-Remix-Status": "302",
			"X-Remix-Replace": "true",
		},
	});
}
