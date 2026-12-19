/**
 * The Solid side of React Router's `useFetcher()`: submits to a page route's action (through its
 * remote module) or a resource route, and loads a page route's loader data or a resource route's JSON.
 * After a submission the queries on screen are revalidated, as React Router revalidates loaders after
 * an action: the router's single-flight consumer does it when following a redirect, the fetcher otherwise.
 *
 * Fetchers given the same `key` share their state and data, as React Router's keyed fetchers do: the
 * data is dropped once the last fetcher of the key unmounts and nothing of it is in flight.
 */
import {
	revalidate,
	useIsRouting,
	useLocation,
	useNavigate,
} from "@solidjs/router";
import { isServer } from "@solidjs/web";
import {
	type Accessor,
	createEffect,
	createMemo,
	createRoot,
	createSignal,
	flush,
	getOwner,
	onSettled,
	runWithOwner,
	type Setter,
	useContext,
} from "solid-js";
import {
	liveQueryKeys,
	skipsSubmissionRevalidation,
} from "~/features/chat/revalidation-scope";
import { resourcePatterns, routes } from "~/routes";
import { logger } from "~/utils/logger";
import { runClientAction } from "./client-action";
import {
	type Match,
	RouteIdContext,
	useMatches,
	useReportActionError,
} from "./matches";
import { loadForPage } from "./page-path";
import { rootInput, rootQuery } from "./root-data";
import { isResourcePath, leafPageMatch } from "./route-match";
import { loaderInput } from "./route-table";
import { isRouteErrorValue, type RemoteActionInput } from "./types";

export type FetcherState = "idle" | "submitting" | "loading";

const UNREACHABLE_SERVER_MESSAGE =
	"Couldn't reach sendou.ink. Try again in a moment";

const [pendingFetcherCount, setPendingFetcherCount] = createSignal(0);

/** How many fetcher submissions and loads are in flight app-wide (client only), for the e2e idle marker. */
export const pendingFetchers = pendingFetcherCount;

const [pendingSubmissionCount, setPendingSubmissionCount] = createSignal(0);

/** How many fetcher submissions (not GET) are in flight app-wide (client only). */
export const pendingSubmissions = pendingSubmissionCount;

function trackPending<T>(work: () => Promise<T>) {
	setPendingFetcherCount((count) => count + 1);
	return work().finally(() =>
		setPendingFetcherCount((count) => Math.max(0, count - 1)),
	);
}

interface SubmitOptions {
	/** Path of the route to submit to, the closest page route by default. */
	action?: string;
	method?: "post" | "get";
	encType?:
		| "application/x-www-form-urlencoded"
		| "application/json"
		| "multipart/form-data";
}

type SubmitPayload =
	| FormData
	| URLSearchParams
	| Record<string, unknown>
	| HTMLFormElement;

export interface FetcherOptions {
	/** Fetchers of the same key share their state and data, e.g. every trigger of one user's card. */
	key?: string | Accessor<string | undefined>;
	/** `false` when nothing the page does changes what the fetcher loaded: submissions don't rerun its load. */
	reloadAfterSubmissions?: boolean;
}

interface FetcherSlot {
	state: Accessor<FetcherState>;
	setState: Setter<FetcherState>;
	data: Accessor<unknown>;
	setData: Setter<unknown>;
	key: string | null;
	users: number;
	inFlight: number;
}

// browser only: the server renders every fetcher idle and empty
const keyedSlots = new Map<string, FetcherSlot>();

export interface Fetcher<T> {
	state: Accessor<FetcherState>;
	data: Accessor<T | undefined>;
	submit: (payload: SubmitPayload, options?: SubmitOptions) => Promise<void>;
	load: (href: string) => Promise<void>;
}

/** A fetcher: its submission/load state and the last result, shared with the fetchers of the same `key`. */
export function useFetcher<T = unknown>(
	fetcherOptions?: FetcherOptions,
): Fetcher<T> {
	const location = useLocation();
	const navigate = useNavigate();
	const matches = useMatches();
	const closestRouteId = useContext(RouteIdContext);
	// the revalidation's reads run under it so a loader redirecting is followed by the router, not a document load
	const owner = getOwner();
	const isRouting = isServer ? () => false : useIsRouting();
	const reportActionError = useReportActionError();
	const ownSlot = createSlot(null);
	const key = () =>
		typeof fetcherOptions?.key === "function"
			? fetcherOptions.key()
			: fetcherOptions?.key;
	const slot = createMemo(() => {
		const currentKey = key();
		if (currentKey === undefined || isServer) return ownSlot;

		return keyedSlot(currentKey);
	});

	// `submit` and `load` act on the slot of the latest key; reading the memo there would be an untracked
	// read when they are called from an effect
	let activeSlot: FetcherSlot | undefined;
	const currentSlot = () =>
		activeSlot ?? (fetcherOptions?.key === undefined ? ownSlot : slot());

	createEffect(slot, (current) => {
		activeSlot = current;
		if (current.key === null) return;

		current.users++;
		keyedSlots.set(current.key, current);

		return () => {
			current.users--;
			dropIfUnused(current);
		};
	});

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

		const target = actionPath ? pageMatch(actionPath) : null;
		const closestMatch = matches().find((match) => match.id === closestRouteId);
		const act = actionPath ? target?.info.act : closestMatch?.info?.act;
		const params = target ? target.params : (closestMatch?.params ?? {});
		const clientAction = (
			actionPath ? target?.info.module?.peek() : closestMatch?.module
		)?.clientAction;

		const fetcherSlot = currentSlot();
		const setData = (value: () => T | undefined) => fetcherSlot.setData(value);
		fetcherSlot.setState("submitting");
		fetcherSlot.inFlight++;
		setPendingSubmissionCount((count) => count + 1);
		try {
			if (act) {
				const input: RemoteActionInput = {
					params,
					pagePath: `${location.pathname}${location.search}`,
					body: options?.encType === "application/json" ? asJson(body) : body,
					encType: options?.encType === "application/json" ? "json" : "form",
				};
				const outcome = clientAction
					? await runClientAction(clientAction, act, input)
					: await answered(() => serverActionOutcome(act, input));
				if (!outcome) {
					showUnreachableServerToast();
					return;
				}
				if (outcome.error) {
					// as React Router: the route's error boundary shows it, no revalidation
					reportActionError(
						target?.info.id ?? closestRouteId ?? "root",
						outcome.error,
					);
					return;
				}
				showResult(fetcherSlot, outcome.result);
				if (outcome.revalidate) {
					await runWithOwner(owner, () =>
						revalidateAfterSubmission(
							matches(),
							body,
							outcome.result,
							location.search,
							isRouting,
						),
					);
				}
			} else if (actionPath) {
				setData(() => undefined);
				const response = await answered(() =>
					fetch(actionPath, {
						method: "POST",
						...resourceRequestBody(body, options?.encType),
					}),
				);
				if (!response || response.status >= 500) {
					showUnreachableServerToast();
					return;
				}
				const result = (await readJson(response)) as T;
				showResult(fetcherSlot, result);
				await runWithOwner(owner, () =>
					revalidateAfterSubmission(
						matches(),
						body,
						result,
						location.search,
						isRouting,
					),
				);
			} else {
				throw new Error("No action to submit to");
			}
		} finally {
			setPendingSubmissionCount((count) => Math.max(0, count - 1));
			settle(fetcherSlot);
		}
	};

	// the client side twin of the server's `errorToast()`: the page and what was typed on it stay as they are
	const showUnreachableServerToast = () => {
		const searchParams = new URLSearchParams(location.search);
		searchParams.delete("__success");
		searchParams.set("__error", UNREACHABLE_SERVER_MESSAGE);

		navigate(`${location.pathname}?${searchParams}${location.hash}`, {
			replace: true,
			scroll: false,
		});
	};

	let loadedHref: string | undefined;
	onSettled(() => {
		if (fetcherOptions?.reloadAfterSubmissions === false) return;

		const reload = () => {
			if (loadedHref) void trackPending(() => load(loadedHref!, true));
		};
		loadedFetchers.add(reload);

		return () => loadedFetchers.delete(reload);
	});

	const load = async (href: string, isRevalidation = false) => {
		loadedHref = href;
		const url = new URL(href, window.location.href);
		const pathname = url.pathname;
		const target = pageMatch(pathname);

		const fetcherSlot = currentSlot();
		const setData = (value: () => T | undefined) => fetcherSlot.setData(value);
		fetcherSlot.setState("loading");
		fetcherSlot.inFlight++;
		try {
			if (target?.info.loaderQuery) {
				const input = loaderInput(target.info, target.params, url.search);
				if (isRevalidation) {
					revalidate(target.info.loaderQuery.keyFor(input));
				}
				const loaderQuery = target.info.loaderQuery;
				const read = await settledOrNavigating(
					loadForPage(`${pathname}${url.search}`, () =>
						isRevalidation
							? runWithOwner(owner, () => loaderQuery(input))
							: loaderQuery(input),
					),
					isRouting,
				);
				if (read) setData(() => read.value as T);
			} else {
				const response = await fetch(`${pathname}${url.search}`);
				const result = (await readJson(response)) as T;
				setData(() => result);
			}
		} finally {
			settle(fetcherSlot);
		}
	};

	return {
		state: () => slot().state(),
		data: () => slot().data() as T | undefined,
		submit: (payload, options) => trackPending(() => submit(payload, options)),
		load: (href) => trackPending(() => load(href)),
	};
}

async function serverActionOutcome(
	act: (input: RemoteActionInput) => Promise<unknown>,
	input: RemoteActionInput,
) {
	const result = await act(input);

	return isRouteErrorValue(result)
		? { error: result }
		: { result, revalidate: true, error: undefined };
}

/**
 * The request's answer, `null` when it failed before reaching the app (a dropped connection, a proxy's
 * 5xx during a deploy): a server function call throws then, the action's own errors being answers.
 */
async function answered<T>(request: () => Promise<T>): Promise<T | null> {
	try {
		return await request();
	} catch (error) {
		if (error instanceof DOMException && error.name === "AbortError") {
			throw error;
		}

		logger.warn("Submission did not reach the server", error);
		return null;
	}
}

/** The page route serving the path, `null` for a resource route (fetched as is, like React Router does). */
function pageMatch(pathname: string) {
	if (isResourcePath(routes, resourcePatterns, pathname)) return null;

	return leafPageMatch(routes, pathname);
}

function createSlot(key: string | null): FetcherSlot {
	// owned by no component: a keyed slot outlives the fetcher that created it
	return runWithOwner(null, () => {
		const [state, setState] = createSignal<FetcherState>("idle");
		const [data, setData] = createSignal<unknown>(undefined);

		return { state, setState, data, setData, key, users: 0, inFlight: 0 };
	});
}

function keyedSlot(key: string) {
	const existing = keyedSlots.get(key);
	if (existing) return existing;

	const slot = createSlot(key);
	keyedSlots.set(key, slot);

	return slot;
}

/**
 * The action's result and the `"loading"` state of the revalidation that follows, as React Router shows
 * them: committed before the revalidation starts, which would otherwise hold them until it lands.
 */
function showResult(slot: FetcherSlot, result: unknown) {
	slot.setData(() => result);
	slot.setState("loading");
	flush();
}

function settle(slot: FetcherSlot) {
	slot.inFlight--;
	if (slot.inFlight > 0) return;

	slot.setState("idle");
	dropIfUnused(slot);
}

function dropIfUnused(slot: FetcherSlot) {
	if (slot.key === null || slot.users > 0 || slot.inFlight > 0) return;
	if (keyedSlots.get(slot.key) === slot) keyedSlots.delete(slot.key);
}

// browser only: reruns the last load of every mounted fetcher that loaded something
const loadedFetchers = new Set<() => void>();

/**
 * Refetches the loaders on screen and reruns fetcher loads after a submission, as React Router
 * revalidates them after every action (a redirect's navigation included). The root's loader only
 * when the submission asks for it with `revalidateRoot`, and not the loaders the action's answer
 * says it can't have changed (its `revalidateScope`).
 */
async function revalidateAfterSubmission(
	matches: Match[],
	body: RemoteActionInput["body"],
	actionResult: unknown,
	search: string,
	isRouting: Accessor<boolean>,
) {
	// the reloads write fetcher state, which the submitting component's scope must not
	runWithOwner(null, () => {
		for (const reload of loadedFetchers) reload();
	});

	// following the action's redirect, whose response the router's single-flight consumer already revalidated every query for
	if (isRouting()) return;

	const revalidateRoot =
		body instanceof FormData
			? body.get("revalidateRoot") === "true"
			: body.revalidateRoot === true || body.revalidateRoot === "true";

	const pages = matches
		.slice(1)
		.filter((match) => match.info?.loaderQuery && match.input);
	const keys = pages.map((match) => match.info!.loaderQuery!.key);
	if (revalidateRoot) keys.push(rootQuery.key);
	// the queries of a level 2 layout around level 1 pages (the tournament's), refreshed as its loader was
	keys.push(
		...liveQueryKeys().filter(
			(key) => !skipsSubmissionRevalidation(key, actionResult),
		),
	);
	if (keys.length > 0) revalidate(keys);

	// the refetches revalidate() started (asking again joins them): done when they have landed
	await settledOrNavigating(
		Promise.allSettled([
			...pages.map((match) => match.info!.loaderQuery!(match.input!)),
			...(revalidateRoot ? [rootQuery(rootInput(search))] : []),
		]),
		isRouting,
	);
}

/**
 * The read's value, or `null` once a navigation is in flight first: a loader read that redirects starts
 * the redirect's navigation and never settles, the router's pending navigation being what to wait on then.
 */
async function settledOrNavigating<T>(
	read: Promise<T>,
	isRouting: Accessor<boolean>,
): Promise<{ value: T } | null> {
	let stopWatching = () => {};
	const navigating = new Promise<null>((resolve) => {
		runWithOwner(null, () =>
			createRoot((dispose) => {
				stopWatching = dispose;
				createEffect(isRouting, (routing) => {
					if (routing) resolve(null);
				});
			}),
		);
	});

	try {
		return await Promise.race([read.then((value) => ({ value })), navigating]);
	} finally {
		stopWatching();
	}
}

function toBody(payload: SubmitPayload): RemoteActionInput["body"] {
	if (payload instanceof HTMLFormElement)
		return formDataBody(new FormData(payload));
	if (payload instanceof FormData) return formDataBody(payload);
	if (payload instanceof URLSearchParams) return fieldsRecord(payload);

	return payload;
}

// server function arguments are sent as JSON, which a FormData can't be: only a form with files stays one
function formDataBody(formData: FormData): RemoteActionInput["body"] {
	const hasFiles = [...formData.values()].some(
		(value) => typeof value !== "string",
	);

	return hasFiles ? formData : fieldsRecord(formData);
}

function fieldsRecord(fields: URLSearchParams | FormData) {
	const result: Record<string, string | string[]> = {};
	for (const key of new Set(fields.keys())) {
		const values = fields.getAll(key) as string[];
		result[key] = values.length === 1 ? values[0] : values;
	}
	return result;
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
