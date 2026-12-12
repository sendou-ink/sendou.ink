/**
 * The vocabulary of loaders, actions, middleware and route modules (`redirect`, `data`, the argument and
 * export types), owned by the app so that server code doesn't depend on a router package. Both React
 * Router and the Solid glue accept what these produce: a redirect is a plain `Response` with a `Location`
 * header and `data()` gives the `{ type: "DataWithResponseInit" }` shape React Router's own `data()` does.
 */

import type { SerializeFrom } from "./remix";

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

/** Request-scoped values shared by the middleware, loaders and actions of one request. */
export interface RouterContextProvider {
	/** The value set for `context`, its default if none was set; throws without either. */
	get<T>(context: RouterContext<T>): T;
	set<C extends RouterContext>(
		context: C,
		value: C extends RouterContext<infer T> ? T : never,
	): void;
}

/** What loaders, actions and middleware are called with. */
interface DataFunctionArgs {
	request: Request;
	/** The page's URL: for a client-side navigation the page navigated to, not the data request's. */
	url: URL;
	params: Params;
	/** The matched route pattern, e.g. `/to/:id`. */
	pattern: string;
	context: Readonly<RouterContextProvider>;
}

export type LoaderFunctionArgs = DataFunctionArgs;
export type ActionFunctionArgs = DataFunctionArgs;

export type LoaderFunction = (args: LoaderFunctionArgs) => unknown;

/**
 * Runs around the loaders and actions of a request (and on a document request around its render).
 * Returning or throwing a `Response` answers the request without calling `next`.
 */
export type MiddlewareFunction<Result = Response> = (
	args: DataFunctionArgs,
	next: () => Promise<Result>,
) => Result | undefined | Promise<Result | undefined>;

export interface ShouldRevalidateFunctionArgs {
	currentUrl: URL;
	currentParams: Params;
	nextUrl: URL;
	nextParams: Params;
	formMethod?: string;
	formAction?: string;
	formEncType?: string;
	text?: string;
	formData?: FormData;
	json?: unknown;
	actionStatus?: number;
	actionResult?: unknown;
	defaultShouldRevalidate: boolean;
}

/** Whether a route's loader reruns after a navigation or submission. */
export type ShouldRevalidateFunction = (
	args: ShouldRevalidateFunctionArgs,
) => boolean;

/** A matched route as the layout's `handle` functions (breadcrumbs) see it. */
export interface UIMatch<Data = unknown, Handle = unknown> {
	id: string;
	pathname: string;
	params: Params;
	/** `undefined` while an error boundary shows instead of the route. */
	loaderData: Data | undefined;
	handle: Handle;
}

type MetaDescriptor =
	| { charSet: "utf-8" }
	| { title: string }
	| { name: string; content: string }
	| { property: string; content: string }
	| { httpEquiv: string; content: string }
	| { "script:ld+json": unknown }
	| { tagName: "meta" | "link"; [name: string]: string }
	| { [name: string]: unknown };

interface MetaArgs<Loader = unknown> {
	data: SerializedLoaderData<Loader> | undefined;
	loaderData: SerializedLoaderData<Loader> | undefined;
	params: Params;
	location: { pathname: string; search: string; hash: string };
	/** The matched routes from the root down to this one. */
	matches: Array<{
		id: string;
		pathname: string;
		params: Params;
		data: unknown;
		loaderData: unknown;
		handle?: unknown;
	}>;
	error: unknown;
}

/** A route module's `meta` export: the document's title and meta tags for the page. */
export type MetaFunction<Loader = unknown> = (
	args: MetaArgs<Loader>,
) => MetaDescriptor[] | undefined;

/** A loader or action result carrying headers or a status besides its data, see {@link data}. */
export interface DataWithResponseInit<D> {
	type: "DataWithResponseInit";
	data: D;
	init: ResponseInit | null;
}

/** Creates a key for a request-scoped value, read back with `context.get(key)`. */
export function createRouterContext<T>(defaultValue?: T): RouterContext<T> {
	return { defaultValue };
}

/** The request-scoped values of one request (React Router creates its own, with the same interface). */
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

/** A redirect `Response` (302 unless `init` says otherwise) to be returned or thrown from a loader, action or middleware. */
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

/** Loader or action data with a status or headers (e.g. `Set-Cookie`) for the response; thrown, the status is an error's. */
export function data<D>(
	value: D,
	init?: number | ResponseInit,
): DataWithResponseInit<D> {
	return {
		type: "DataWithResponseInit",
		data: value,
		init: (typeof init === "number" ? { status: init } : init) ?? null,
	};
}

// as React Router does: an absolute URL must name its scheme plainly (e.g. not `http:/evil.com`)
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

type SerializedLoaderData<Loader> = Loader extends (...args: any[]) => unknown
	? SerializeFrom<Loader>
	: unknown;
