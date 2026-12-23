/**
 * The vocabulary of middleware and redirects (`redirect`, the argument types), owned by the app so that server code
 * doesn't depend on a router package. A redirect is a plain `Response` with a `Location`
 * header.
 */

const DEFAULT_REDIRECT_STATUS = 302;
const ABSOLUTE_URL_REGEX = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const VALIDATION_BASE_URL = new URL("http://localhost");

/** Route params by name, `undefined` for an optional one that is absent. */
export type Params<Key extends string = string> = {
	readonly [key in Key]: string | undefined;
};

/** A key for a request-scoped value that middleware sets on the {@link RouterContextProvider}. */
export interface RouterContext<T = unknown> {
	defaultValue?: T;
}

/** Request-scoped values shared by the middleware of one request. */
export interface RouterContextProvider {
	/** The value set for `context`, its default if none was set; throws without either. */
	get<T>(context: RouterContext<T>): T;
	set<C extends RouterContext>(
		context: C,
		value: C extends RouterContext<infer T> ? T : never,
	): void;
}

/** What middleware is called with. */
interface MiddlewareArgs {
	request: Request;
	/** The request's URL, for a read of a root query the one of the page it is read for. */
	url: URL;
	params: Params;
	/** The matched route pattern, e.g. `/to/:id`. */
	pattern: string;
	context: Readonly<RouterContextProvider>;
}

/**
 * Runs around the handling of a request: a page's render, a server function call or a resource route.
 * Returning or throwing a `Response` answers the request without calling `next`.
 */
export type MiddlewareFunction<Result = Response> = (
	args: MiddlewareArgs,
	next: () => Promise<Result>,
) => Result | undefined | Promise<Result | undefined>;

/** Creates a key for a request-scoped value, read back with `context.get(key)`. */
export function createRouterContext<T>(defaultValue?: T): RouterContext<T> {
	return { defaultValue };
}

/** The request-scoped values of one request. */
export function createRouterContextProvider(): RouterContextProvider {
	const values = new Map<RouterContext, unknown>();

	return {
		get<T>(context: RouterContext<T>): T {
			if (values.has(context)) return values.get(context) as T;
			if (context.defaultValue !== undefined) return context.defaultValue;

			throw new Error("No value found for context");
		},
		set(context, value) {
			values.set(context, value);
		},
	};
}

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
