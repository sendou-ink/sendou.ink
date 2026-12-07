/**
 * Runs the unchanged React Router style loaders and actions behind the per-route `"use server"`
 * modules (`*.remote.ts`). Builds the request they expect from the incoming one, with the page's
 * URL in place of the server function endpoint's, and turns what they throw into what the Solid
 * router understands: redirects stay redirects, other `Response`s become a {@link RouteErrorValue}.
 */
import { getRequestEvent, redirect } from "@solidjs/web";
import { RouterContextProvider } from "react-router";
import { runWithRequestContext } from "~/utils/request-context.server";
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
	const url = pageUrl(`${input.pathname}${input.search}`);
	const request = new Request(url, {
		headers: incomingRequest().headers,
		signal: incomingRequest().signal,
	});

	try {
		const result = await runWithRequestContext({ url }, () =>
			loader({
				request,
				params: input.params,
				url,
				context: new RouterContextProvider(),
				pattern: input.pathname,
			} satisfies LoaderArgs),
		);

		return unwrapResult(result) as Awaited<ReturnType<T>>;
	} catch (error) {
		return fromThrown(error);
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

	try {
		const result = await runWithRequestContext({ url }, () =>
			action({
				request,
				params: input.params,
				url,
				context: new RouterContextProvider(),
				pattern: url.pathname,
			} satisfies LoaderArgs),
		);

		return unwrapResult(result) as Awaited<ReturnType<T>>;
	} catch (error) {
		return fromThrown(error);
	}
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

function unwrapResult(result: unknown) {
	if (result instanceof Response) return fromThrown(result);
	if (isDataWithResponseInit(result)) {
		applyResponseInit(result.init);
		return result.data;
	}

	return result;
}

function fromThrown(error: unknown): RouteErrorValue {
	if (!(error instanceof Response)) throw error;

	const location = error.headers.get("Location");
	if (location && error.status >= 300 && error.status < 400) {
		throw redirect(location, {
			status: error.status,
			headers: forwardedHeaders(error.headers),
		});
	}

	return { __routeError: { status: error.status } };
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
