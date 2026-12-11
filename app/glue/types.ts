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

/**
 * A loader or action that threw instead of returning answers with this: a non-redirect `Response` (404,
 * 401…) or `data(value, { status })` as its status and body, anything else as a 500 with the error.
 */
export interface RouteErrorValue {
	__routeError: {
		status: number;
		statusText: string;
		/** The thrown response's body (text or the `data()` value), `undefined` for an unexpected error. */
		data?: unknown;
		/** An unexpected error's message and stack (the stack in development only). */
		error?: { message: string; stack?: string };
		/** Thrown by a route middleware while rendering the document, so (as in React Router) no loader ran. */
		beforeLoaders?: boolean;
	};
}

/** What React Router's `useRouteError()` gives for a thrown response: status and body. */
export interface RouteErrorResponse {
	status: number;
	statusText: string;
	data: unknown;
	internal: boolean;
}

export function isRouteErrorValue(value: unknown): value is RouteErrorValue {
	return (
		typeof value === "object" &&
		value !== null &&
		"__routeError" in value &&
		typeof (value as RouteErrorValue).__routeError?.status === "number"
	);
}

/** React Router's `isRouteErrorResponse`: whether a route error is a thrown response rather than an unexpected error. */
export function isRouteErrorResponse(
	error: unknown,
): error is RouteErrorResponse {
	return (
		typeof error === "object" &&
		error !== null &&
		typeof (error as RouteErrorResponse).status === "number" &&
		typeof (error as RouteErrorResponse).statusText === "string" &&
		typeof (error as RouteErrorResponse).internal === "boolean" &&
		"data" in error
	);
}

/** The error a route's error boundary gets, as React Router's `useRouteError()` would give it. */
export function routeErrorOf(
	value: RouteErrorValue,
): RouteErrorResponse | Error {
	const { status, statusText, data, error } = value.__routeError;
	if (error) {
		const result = new Error(error.message);
		result.stack = error.stack;
		return result;
	}

	return { status, statusText, data, internal: false };
}
