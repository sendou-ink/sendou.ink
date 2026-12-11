/**
 * The Solid side of React Router's `useFetcher()`: submits to a page route's action (through its
 * remote module) or a resource route, and loads a page route's loader data or a resource route's JSON.
 * After a submission the router's single-flight consumer follows a redirect and revalidates the
 * queries on screen, as React Router revalidates loaders after an action.
 */
import { useLocation } from "@solidjs/router";
import { type Accessor, createSignal, useContext } from "solid-js";
import { routes } from "~/routes.solid";
import { RouteIdContext, useMatches } from "./matches.solid";
import { leafPageMatch } from "./route-match";
import { loaderInput } from "./route-table.solid";
import type { RemoteActionInput } from "./types";

export type FetcherState = "idle" | "submitting" | "loading";

const [pendingFetcherCount, setPendingFetcherCount] = createSignal(0);

/** How many fetcher submissions and loads are in flight app-wide (client only), for the e2e idle marker. */
export const pendingFetchers = pendingFetcherCount;

function trackPending<T>(work: () => Promise<T>) {
	setPendingFetcherCount((count) => count + 1);
	return work().finally(() =>
		setPendingFetcherCount((count) => Math.max(0, count - 1)),
	);
}

export interface SubmitOptions {
	/** Path of the route to submit to, the closest page route by default. */
	action?: string;
	method?: "post" | "get";
	encType?:
		| "application/x-www-form-urlencoded"
		| "application/json"
		| "multipart/form-data";
}

export type SubmitPayload =
	| FormData
	| URLSearchParams
	| Record<string, unknown>
	| HTMLFormElement;

export interface Fetcher<T> {
	state: Accessor<FetcherState>;
	data: Accessor<T | undefined>;
	submit: (payload: SubmitPayload, options?: SubmitOptions) => Promise<void>;
	load: (href: string) => Promise<void>;
}

/** A fetcher: its own submission/load state and the last result. */
export function useFetcher<T = unknown>(): Fetcher<T> {
	const location = useLocation();
	const matches = useMatches();
	const closestRouteId = useContext(RouteIdContext);
	const [state, setState] = createSignal<FetcherState>("idle");
	const [data, setData] = createSignal<T | undefined>(undefined);

	const submit = async (payload: SubmitPayload, options?: SubmitOptions) => {
		const body = toBody(payload);
		const actionPath = options?.action
			? new URL(options.action, window.location.href).pathname
			: null;

		if (options?.method === "get") {
			const search = new URLSearchParams(body as Record<string, string>);
			await load(`${actionPath ?? location.pathname}?${search}`);
			return;
		}

		const target = actionPath ? leafPageMatch(routes, actionPath) : null;
		const act = target
			? target.info.act
			: matches().find((match) => match.id === closestRouteId)?.info?.act;
		const params = target
			? target.params
			: (matches().find((match) => match.id === closestRouteId)?.params ?? {});

		setState("submitting");
		try {
			if (act) {
				const input: RemoteActionInput = {
					params,
					pagePath: `${location.pathname}${location.search}`,
					body: options?.encType === "application/json" ? asJson(body) : body,
					encType: options?.encType === "application/json" ? "json" : "form",
				};
				const result = (await act(input)) as T;
				setData(() => result);
			} else if (actionPath) {
				setData(() => undefined);
				const response = await fetch(actionPath, {
					method: "POST",
					...resourceRequestBody(body, options?.encType),
				});
				const result = (await readJson(response)) as T;
				setData(() => result);
			} else {
				throw new Error("No action to submit to");
			}
		} finally {
			setState("idle");
		}
	};

	const load = async (href: string) => {
		const url = new URL(href, window.location.href);
		const pathname = url.pathname;
		const target = leafPageMatch(routes, pathname);

		setState("loading");
		try {
			if (target?.info.loaderQuery) {
				const result = await target.info.loaderQuery(
					loaderInput(target.info, target.params, url.search),
				);
				setData(() => result as T);
			} else {
				const response = await fetch(`${pathname}${url.search}`);
				const result = (await readJson(response)) as T;
				setData(() => result);
			}
		} finally {
			setState("idle");
		}
	};

	return {
		state,
		data,
		submit: (payload, options) => trackPending(() => submit(payload, options)),
		load: (href) => trackPending(() => load(href)),
	};
}

function toBody(payload: SubmitPayload): RemoteActionInput["body"] {
	if (payload instanceof HTMLFormElement) return new FormData(payload);
	if (payload instanceof FormData) return payload;
	if (payload instanceof URLSearchParams) {
		const result: Record<string, string | string[]> = {};
		for (const key of new Set(payload.keys())) {
			const values = payload.getAll(key);
			result[key] = values.length === 1 ? values[0] : values;
		}
		return result;
	}

	return payload;
}

function resourceRequestBody(
	body: RemoteActionInput["body"],
	encType: SubmitOptions["encType"],
): RequestInit {
	if (body instanceof FormData) return { body };
	if (encType === "application/json") {
		return {
			body: JSON.stringify(body),
			headers: { "Content-Type": "application/json" },
		};
	}

	const fields = new URLSearchParams();
	for (const [name, value] of Object.entries(body)) {
		for (const item of Array.isArray(value) ? value : [value]) {
			if (item !== undefined && item !== null)
				fields.append(name, String(item));
		}
	}
	return { body: fields };
}

async function readJson(response: Response) {
	const text = await response.text();
	if (!text) return undefined;

	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** What the action reads after React Router's JSON encoding: `undefined` keys dropped, dates as strings. */
function asJson(body: RemoteActionInput["body"]): RemoteActionInput["body"] {
	if (body instanceof FormData) return body;

	return JSON.parse(JSON.stringify(body));
}
