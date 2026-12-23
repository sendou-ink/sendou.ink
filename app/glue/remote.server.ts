/**
 * Runs the unchanged React Router style loaders and actions behind the per-route `"use server"`
 * modules (`*.remote.ts`). Builds the request they expect from the incoming one, with the page's
 * URL in place of the server function endpoint's, and turns what they throw into what the Solid
 * router understands: redirects stay redirects, anything else thrown (other `Response`s, `data()` with
 * a status, unexpected errors) becomes a {@link RouteErrorValue} the route's error boundary renders.
 */
import { getRequestEvent, redirect } from "@solidjs/web";
import {
	createRouterContextProvider,
	type RouterContextProvider,
} from "~/utils/http";
import { logger } from "~/utils/logger";
import { runWithRequestContext } from "~/utils/request-context.server";
import { embedAsJson } from "./document-json.server";
import { claimedPagePath, isPathWithin } from "./page-path-header";
import type {
	RemoteActionInput,
	RemoteLoaderInput,
	RouteErrorValue,
} from "./types";

type LoaderArgs = {
	request: Request;
	params: Record<string, string | undefined>;
	url: URL;
	context: RouterContextProvider;
	pattern: string;
};

type AnyLoader = (args: any) => unknown;

/** Calls a loader as React Router would for the page `input` describes. */
export async function runLoader<T extends AnyLoader>(
	loader: T,
	input: RemoteLoaderInput,
): Promise<Awaited<ReturnType<T>> | RouteErrorValue> {
	const url = pageUrl(`${loaderPathname(input)}${input.search}`);
	const request = new Request(url, {
		headers: incomingRequest().headers,
		signal: incomingRequest().signal,
	});
	const args: LoaderArgs = {
		request,
		params: input.params,
		url,
		context: createRouterContextProvider(),
		pattern: input.pathname,
	};

	try {
		const result = await runWithRequestContext({ url }, () => loader(args));

		return asTransportValue(await unwrapResult(result)) as Awaited<
			ReturnType<T>
		>;
	} catch (error) {
		return fromThrown(error, request);
	}
}

/** Calls an action as React Router would for a submission from the page `input` names. */
export async function runAction<T extends AnyLoader>(
	action: T,
	input: RemoteActionInput,
): Promise<Awaited<ReturnType<T>> | RouteErrorValue> {
	const url = pageUrl(input.pagePath);
	const request = new Request(url, {
		method: "POST",
		...actionBody(input),
		signal: incomingRequest().signal,
	});
	const args: LoaderArgs = {
		request,
		params: input.params,
		url,
		context: createRouterContextProvider(),
		pattern: url.pathname,
	};

	try {
		const result = await runWithRequestContext({ url }, () => action(args));

		return asTransportValue(await unwrapResult(result)) as Awaited<
			ReturnType<T>
		>;
	} catch (error) {
		return fromThrown(error, request);
	}
}

/**
 * The path the loader sees: the page's, as React Router gave every loader the page URL (a layout redirecting
 * to the canonical URL of the page below it), when the page is below the route; its own path otherwise.
 */
function loaderPathname(input: RemoteLoaderInput) {
	const pagePathname =
		isDocumentRender() || isFlightCollection()
			? new URL(incomingRequest().url).pathname
			: claimedPagePath(incomingRequest())?.split("?")[0];

	return pagePathname && isPathWithin(pagePathname, input.pathname)
		? pagePathname
		: input.pathname;
}

/**
 * A server function call's result as plain JSON, which is what React Router's patched `.data` responses
 * carried: undefined fields dropped, dates as strings. The transport would otherwise fall back to its
 * serialized format for any `undefined`, about twice the size and several times the cost to encode and
 * decode. A loader read is answered with the JSON text itself, stringified once. A server render keeps
 * the loader's own value, which the document embeds as JSON.
 */
function asTransportValue(value: unknown) {
	if (value === undefined) return value;
	if (isFlightCollection()) return JSON.parse(JSON.stringify(value));
	if (isDocumentRender()) return embedAsJson(value);
	if (incomingRequest().method === "GET") {
		return new Response(JSON.stringify(value), {
			headers: {
				"Content-Type": "application/json",
				"X-Content-Raw": "1",
				"X-Server-Function-Format": "8",
			},
		});
	}

	return JSON.parse(JSON.stringify(value));
}

/** Whether this runs for the server render of a page, not for a server function call of the client. */
function isDocumentRender() {
	return (
		!isFlightCollection() &&
		!new URL(incomingRequest().url).pathname.startsWith("/_server")
	);
}

/**
 * Whether this runs for a single-flight mutation's response, where the router reruns the preloads of the page the
 * client shows next with a request for that page (`server-functions-setup.server.ts`).
 */
function isFlightCollection() {
	const event = getRequestEvent() as
		| { router?: { dataOnly?: unknown } }
		| undefined;

	return Boolean(event?.router?.dataOnly);
}

function incomingRequest() {
	const event = getRequestEvent();
	if (!event) throw new Error("runLoader called outside of a request");

	return event.request;
}

function pageUrl(path: string) {
	if (!path.startsWith("/") || path.startsWith("//")) {
		throw new Error(`Not a same-origin path: ${path}`);
	}

	return new URL(path, new URL(incomingRequest().url).origin);
}

function actionBody(input: RemoteActionInput) {
	const headers = new Headers(incomingRequest().headers);
	headers.delete("content-length");
	headers.delete("content-type");

	if (input.body instanceof FormData) {
		return { headers, body: input.body };
	}
	if (input.encType === "json") {
		headers.set("content-type", "application/json");
		return { headers, body: JSON.stringify(input.body ?? {}) };
	}

	headers.set("content-type", "application/x-www-form-urlencoded");
	const fields = new URLSearchParams();
	for (const [name, value] of Object.entries(input.body ?? {})) {
		for (const item of Array.isArray(value) ? value : [value]) {
			if (item !== undefined && item !== null)
				fields.append(name, String(item));
		}
	}

	return { headers, body: fields };
}

async function unwrapResult(result: unknown) {
	if (result instanceof Response) return fromThrown(result);
	if (isDataWithResponseInit(result)) {
		applyResponseInit(result.init);
		return result.data;
	}

	return result;
}

async function fromThrown(
	error: unknown,
	request?: Request,
): Promise<RouteErrorValue> {
	if (error instanceof Response) {
		const location = error.headers.get("Location");
		if (location && error.status >= 300 && error.status < 400) {
			throw redirect(location, {
				status: error.status,
				headers: forwardedHeaders(error.headers),
			});
		}

		return {
			__routeError: {
				status: error.status,
				statusText: error.statusText,
				data: await responseBody(error),
			},
		};
	}
	if (isDataWithResponseInit(error)) {
		return {
			__routeError: {
				status: error.init?.status ?? 500,
				statusText: error.init?.statusText ?? "",
				data: error.data,
			},
		};
	}

	if (!request?.signal.aborted) logger.error(error);

	return {
		__routeError: {
			status: 500,
			statusText: "",
			error: unexpectedError(error),
		},
	};
}

async function responseBody(response: Response) {
	const text = await response.text();
	if (response.headers.get("Content-Type")?.includes("application/json")) {
		try {
			return JSON.parse(text);
		} catch {
			return text;
		}
	}

	return text;
}

/** As React Router sanitizes it: the message and stack in development, a generic message in production. */
function unexpectedError(error: unknown) {
	if (!import.meta.env.DEV) return { message: "Unexpected Server Error" };
	if (error instanceof Error) {
		return { message: error.message, stack: error.stack };
	}

	return { message: String(error) };
}

function forwardedHeaders(headers: Headers) {
	const result = new Headers();
	for (const cookie of headers.getSetCookie()) {
		result.append("Set-Cookie", cookie);
	}

	return result;
}

interface DataWithResponseInit {
	type: "DataWithResponseInit";
	data: unknown;
	init: ResponseInit | null;
}

function isDataWithResponseInit(value: unknown): value is DataWithResponseInit {
	return (
		typeof value === "object" &&
		value !== null &&
		(value as DataWithResponseInit).type === "DataWithResponseInit"
	);
}

function applyResponseInit(init: ResponseInit | null) {
	if (!init?.headers) return;

	const event = getRequestEvent() as
		| (ReturnType<typeof getRequestEvent> & { response?: { headers: Headers } })
		| undefined;
	const headers = new Headers(init.headers);
	for (const cookie of headers.getSetCookie()) {
		event?.response?.headers.append("Set-Cookie", cookie);
	}
}
