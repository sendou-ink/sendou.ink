/** What a route's loader is called with over the wire: only what its own URL already shows. */
export interface RemoteLoaderInput {
	/** Params of the route's own path pattern (and its parents'). */
	params: Record<string, string>;
	/** The part of the page's path the route matched. */
	pathname: string;
	/** The page's search string (with the leading `?`), only the params the loader reads. */
	search: string;
}

/** What a route's action is called with over the wire. */
export interface RemoteActionInput {
	params: Record<string, string>;
	/** Path and search of the page the action was submitted from, the target of a toast redirect back. */
	pagePath: string;
	/** Query keys to revalidate after the action, `undefined` meaning every query on screen. */
	revalidate?: string[];
	/** `FormData` for a multipart form, the fields of a url-encoded form, or the JSON value of a JSON submit. */
	body: FormData | Record<string, unknown>;
	/** How a plain object `body` is encoded for the action, url-encoded form fields by default. */
	encType?: "form" | "json";
}

/** A loader that threw a non-redirect `Response` (404, 401…) answers with this instead of data. */
export interface RouteErrorValue {
	__routeError: { status: number };
}

export function isRouteErrorValue(value: unknown): value is RouteErrorValue {
	return (
		typeof value === "object" &&
		value !== null &&
		"__routeError" in value &&
		typeof (value as RouteErrorValue).__routeError?.status === "number"
	);
}
