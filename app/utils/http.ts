/**
 * The vocabulary of middleware and redirects (`redirect`, the page middleware type), owned by the app so that server code
 * doesn't depend on a router package. A redirect is a plain `Response` with a `Location`
 * header.
 */
import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { isSameSitePath } from "./urls";

const DEFAULT_REDIRECT_STATUS = 302;
const ABSOLUTE_URL_REGEX = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const VALIDATION_BASE_URL = new URL("http://localhost");

/** Route params by name, `undefined` for an optional one that is absent. */
export type Params<Key extends string = string> = {
	readonly [key in Key]: string | undefined;
};

/**
 * Middleware a page's route file exports, run around the server render of the page and of those below it.
 * Returning or throwing a `Response` answers the request without calling `next`.
 */
export type PageMiddleware = (
	event: StartRequestEvent,
	next: () => Promise<Response>,
	page: { params: Params },
) => Response | Promise<Response>;

/** A redirect `Response` (302 unless `init` says otherwise) to be returned or thrown from a server function or middleware. */
export function redirect(
	url: string,
	init: number | ResponseInit = DEFAULT_REDIRECT_STATUS,
) {
	assertNotObfuscatedExternalUrl(url);

	const responseInit = typeof init === "number" ? { status: init } : init;
	const headers = new Headers(responseInit.headers);
	headers.set("Location", url);

	return new Response(null, {
		...responseInit,
		status: responseInit.status ?? DEFAULT_REDIRECT_STATUS,
		headers,
	});
}

/** A `returnTo` form value narrowed to a same-site path, so that redirecting to it can not leave the site. */
export function safeReturnTo(value: FormDataEntryValue | null) {
	if (typeof value !== "string" || !isSameSitePath(value)) return null;

	return value;
}

// an absolute URL must name its scheme plainly (e.g. not `http:/evil.com`)
function assertNotObfuscatedExternalUrl(destination: string) {
	const withoutNewlines = destination.replace(/[\t\n\r]/g, "");
	let start = 0;
	while (withoutNewlines.charCodeAt(start) <= 32) start++;
	if (!ABSOLUTE_URL_REGEX.test(withoutNewlines.slice(start))) return;

	let target: URL;
	try {
		target = new URL(destination, VALIDATION_BASE_URL);
	} catch {
		return;
	}

	if (!isExplicitUrl(destination, target)) {
		throw new Error("External navigation is not allowed");
	}
}

function isExplicitUrl(destination: string, target: URL) {
	if (destination.startsWith("//")) return true;

	const protocol = target.protocol.toLowerCase();
	if (!destination.toLowerCase().startsWith(protocol)) return false;

	return (
		target.host === "" || destination.slice(protocol.length).startsWith("//")
	);
}
