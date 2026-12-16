/**
 * The matched routes, root to leaf, the Solid side of React Router's `useMatches()`: route id, params,
 * pathname, the route module's `handle` and its loader data. Created once by the root layout
 * ({@link RouteMatchesProvider}) so the layout (breadcrumbs, nav item, meta tags) and the pages read
 * the same loader data. Each route's data is an async memo over its cached loader `query`, so a
 * pending one holds the navigation until it lands; the data itself is plain, not a store.
 *
 * A loader that threw answers with a route error value instead of data. As in React Router, the
 * shallowest erroring route's error renders in the closest route at or above it that exports an
 * `ErrorBoundary` (the root's being the app's `Catcher`), replacing that route and everything below it.
 */
import { useLocation, useRouteMatches } from "@solidjs/router";
import {
	dynamic,
	getRequestEvent,
	httpStatus,
	isServer,
	type JSX,
} from "@solidjs/web";
import { isDeepEqual } from "remeda";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	Errored,
	mapArray,
	Show,
	useContext,
} from "solid-js";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import type { SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	useDropLoaderResultsOfLeftPages,
	useFreshLoadersOnBackForward,
} from "./back-forward";
import { exposeLoaderDataUrlsToE2E } from "./e2e-loader-urls";
import { loadForPage } from "./page-path";
import {
	loaderInput,
	type PageRouteInfo,
	type RouteModule,
} from "./route-table";
import {
	isRouteErrorValue,
	type RemoteLoaderInput,
	type RouteErrorResponse,
	type RouteErrorValue,
	routeErrorOf,
} from "./types";

export interface Match {
	id: string;
	/** The route's own path, its pattern filled with the params. */
	pathname: string;
	params: Record<string, string>;
	handle: SendouRouteHandle | undefined;
	module: RouteModule | undefined;
	/** The route's loader data (plain, replaced on revalidation); `undefined` for routes without a loader or whose loader threw. */
	data: Record<string, unknown> | undefined;
	/** Same as `data`, the name React Router's matches use. */
	loaderData: Record<string, unknown> | undefined;
	/** What the route's loader threw, `undefined` if it answered with data. */
	error: RouteErrorValue | undefined;
	info: PageRouteInfo | undefined;
	/** What the route's loader is called with, for a page route of the app's routes. */
	input?: RemoteLoaderInput;
	/** The server render's loader redirected: the document answers with the redirect, the route renders nothing (as in React Router). */
	redirected?: boolean;
}

/** The route rendering the error of the shallowest route whose loader threw. */
export interface ErrorBoundaryMatch {
	/** Id of the route whose `ErrorBoundary` renders, `"root"` for the app's. */
	id: string;
	/** Its position in the matches, root being 0. */
	index: number;
	/** The error as React Router's `useRouteError()` gives it. */
	error: RouteErrorResponse | Error;
	status: number;
	/** A middleware threw while rendering the document: React Router had no loader data, root's included. */
	beforeLoaders: boolean;
}

function notFoundError(pathname: string): RouteErrorValue {
	return {
		__routeError: {
			status: 404,
			statusText: "Not Found",
			data: `Error: No route matches URL "${pathname}"`,
		},
	};
}

const MatchesContext = createContext<Accessor<Match[]>>();
const ErrorBoundaryContext = createContext<Accessor<ErrorBoundaryMatch | null>>(
	() => null,
);
const CLIENT_ONLY_SEARCH = "__clientOnlySearch";

/** Navigation state of a search param write that changes no loader's params, as React Router's `history.replaceState` would. */
export const clientOnlySearchState = { [CLIENT_ONLY_SEARCH]: true };

function isClientOnlySearchWrite(state: unknown) {
	return (
		typeof state === "object" &&
		state !== null &&
		(state as Record<string, unknown>)[CLIENT_ONLY_SEARCH] === true
	);
}

type ActionErrorReporter = (routeId: string, value: RouteErrorValue) => void;
const ActionErrorContext = createContext<ActionErrorReporter>(() => {});

/** Shows what a route's action threw (a non-redirect response or an error) in the route's error boundary. */
export function useReportActionError(): ActionErrorReporter {
	return useContext(ActionErrorContext);
}

/** Id of the closest page route. */
export const RouteIdContext = createContext<string | null>(null);

/** Provides the matched routes to the app, the root route (with the given root loader data) first. */
export function RouteMatchesProvider(props: {
	rootData: Record<string, unknown>;
	rootHandle: SendouRouteHandle;
	children: JSX.Element;
}) {
	const routeMatches = useRouteMatches();
	const location = useLocation();
	// plain objects: `useParams()` lazily creates a router-owned memo per key, shifting hydration ids
	const params = () => routeMatches().at(-1)?.params ?? {};

	const pages = createMemo(
		() =>
			routeMatches()
				.map((match) => match.route.info?.page)
				.filter((info): info is PageRouteInfo => Boolean(info)),
		{
			equals: (a, b) => a.length === b.length && a.every((x, i) => x === b[i]),
		},
	);

	const pageMatches = mapArray(pages, (info) => {
		// the page a read is made for: where the router is or is heading, a redirect's target included
		let pagePath = "";
		const input = createMemo(
			(previous: RemoteLoaderInput | undefined) => {
				pagePath = `${location.pathname}${location.search}`;
				const next = loaderInput(info, params(), location.search);
				// a write of params no loader reads (React Router's `history.replaceState`) refetches nothing
				return previous &&
					isClientOnlySearchWrite(location.state) &&
					previous.pathname === next.pathname
					? previous
					: next;
			},
			{ equals: isDeepEqual },
		);
		const loaderQuery = info.loaderQuery;
		let lastLoaded: unknown;
		const data = loaderQuery
			? createMemo(() => {
					const value = input();
					const read = loadForPage(pagePath, () =>
						loaderQuery(value),
					) as Promise<Record<string, unknown>>;
					if (isServer || !(read instanceof Promise)) return read;
					// the first read is left as is, hydration resolving it from the server's data
					if (lastLoaded === undefined) {
						read.then((loaded) => {
							lastLoaded ??= loaded;
						}, noop);
						return read;
					}

					// a refetch keeps the objects that did not change, so `<For>` keeps their rows as React's keys did
					return read.then((loaded) => {
						lastLoaded = sharedWithPrevious(lastLoaded, loaded);
						return lastLoaded as Record<string, unknown>;
					});
				})
			: undefined;
		const module = createMemo(
			() =>
				info.module ? (info.module.peek() ?? info.module.preload()) : undefined,
			{ transparent: true },
		);
		const error = (): RouteErrorValue | undefined => {
			if (info.notFound) return notFoundError(location.pathname);
			const value = data?.();

			return isRouteErrorValue(value) ? value : undefined;
		};
		const loaderData = () => {
			const value = data?.();

			return isRouteErrorValue(value) ? undefined : value;
		};
		// the router resolves a redirecting query to `undefined` on the server, the client's stays pending
		const redirected = () =>
			isServer && data !== undefined && data() === undefined
				? isRedirectResponse()
				: false;

		const match: Match = {
			id: info.id,
			get pathname() {
				return input().pathname;
			},
			get params() {
				return input().params;
			},
			get module() {
				return module();
			},
			get handle() {
				return module()?.handle as SendouRouteHandle | undefined;
			},
			get data() {
				return loaderData();
			},
			get loaderData() {
				return loaderData();
			},
			get error() {
				return error();
			},
			get input() {
				return input();
			},
			get redirected() {
				return redirected();
			},
			info,
		};

		return match;
	});

	const rootMatch: Match = {
		id: "root",
		pathname: "/",
		params: {},
		handle: props.rootHandle,
		module: undefined,
		get data() {
			return props.rootData;
		},
		get loaderData() {
			return props.rootData;
		},
		error: undefined,
		info: undefined,
	};

	const matches = createMemo(() => [rootMatch, ...pageMatches()]);
	if (IS_E2E_TEST_RUN && !isServer) {
		exposeLoaderDataToE2E(matches);
		exposeLoaderDataUrlsToE2E();
	}
	useFreshLoadersOnBackForward(matches);
	useDropLoaderResultsOfLeftPages(matches);

	// what a fetcher's action threw, shown until the location changes as React Router does
	const [actionError, setActionError] = createSignal<{
		routeId: string;
		value: RouteErrorValue;
		location: string;
	} | null>(null);
	const reportActionError: ActionErrorReporter = (routeId, value) =>
		setActionError({
			routeId,
			value,
			location: `${location.pathname}${location.search}`,
		});

	const errorBoundary = createMemo((): ErrorBoundaryMatch | null => {
		const all = matches();
		let errorIndex = all.findIndex((match) => match.error);
		let value = errorIndex === -1 ? undefined : all[errorIndex].error;
		const reported = actionError();
		if (
			!value &&
			reported &&
			reported.location === `${location.pathname}${location.search}`
		) {
			errorIndex = all.findIndex((match) => match.id === reported.routeId);
			value = reported.value;
		}
		if (errorIndex === -1 || !value) return null;

		let index = errorIndex;
		while (index > 0 && !all[index].module?.ErrorBoundary) index--;

		return {
			id: all[index].id,
			index,
			error: routeErrorOf(value),
			status: value.__routeError.status,
			beforeLoaders: value.__routeError.beforeLoaders === true,
		};
	});

	return (
		<MatchesContext value={matches}>
			<ErrorBoundaryContext value={errorBoundary}>
				<ActionErrorContext value={reportActionError}>
					{props.children}
				</ActionErrorContext>
			</ErrorBoundaryContext>
		</MatchesContext>
	);
}

/** Fixed matched routes for component tests, the last one being the page that {@link useLoaderData} reads. */
export function StaticMatchesProvider(props: {
	matches: Match[];
	children: JSX.Element;
}) {
	return (
		<MatchesContext value={() => props.matches}>
			<RouteIdContext value={props.matches.at(-1)?.id ?? null}>
				{props.children}
			</RouteIdContext>
		</MatchesContext>
	);
}

/** The matched routes, root first. */
export function useMatches(): Accessor<Match[]> {
	return useContext(MatchesContext);
}

/** The route rendering a loader's error and the error, `null` when no loader threw. */
export function useErrorBoundary(): Accessor<ErrorBoundaryMatch | null> {
	return useContext(ErrorBoundaryContext);
}

/** Renders a page route: knows which route it is for {@link useLoaderData}, or renders its `ErrorBoundary` when it is the one showing a loader's error. */
export function RouteScope(props: {
	id: string;
	module: () => RouteModule | undefined;
	/** The route exports an `ErrorBoundary`, which also shows what the route or one below it throws while rendering. */
	errorBoundary?: boolean;
	children: JSX.Element;
}) {
	const errorBoundary = useErrorBoundary();
	const matches = useMatches();
	const ownError = () => {
		const boundary = errorBoundary();

		return boundary?.id === props.id ? boundary : null;
	};
	const redirected = () =>
		isServer &&
		matches().some((match) => match.id === props.id && match.redirected);

	return (
		<RouteIdContext value={props.id}>
			<Show when={!redirected()}>
				<Show
					when={ownError()}
					fallback={
						props.errorBoundary ? (
							<RenderErrorBoundary component={props.module()?.ErrorBoundary}>
								{props.children}
							</RenderErrorBoundary>
						) : (
							props.children
						)
					}
				>
					{(boundary) => (
						<RouteErrorBoundary
							status={boundary().status}
							error={boundary().error}
							component={props.module()?.ErrorBoundary}
						/>
					)}
				</Show>
			</Show>
		</RouteIdContext>
	);
}

/**
 * Shows what its children throw while rendering in `component` (a route's `ErrorBoundary`) until the location
 * changes, with the status of a thrown `Response` (a query's `notFound()`) or else 500, as React Router does.
 */
export function RenderErrorBoundary(props: {
	component: RouteModule["ErrorBoundary"];
	children: JSX.Element;
}) {
	const location = useLocation();
	let resetShownError: (() => void) | undefined;

	// here, as a memo or effect created at the top of a server-rendered fallback shifts its hydration keys
	createEffect(
		() => location.pathname,
		() => resetShownError?.(),
		{ defer: true },
	);

	return (
		<Errored
			fallback={(error, reset) => {
				resetShownError = reset;

				return (
					<RouteErrorBoundary
						status={renderErrorStatus(error())}
						error={error()}
						component={props.component}
					/>
				);
			}}
		>
			{props.children}
		</Errored>
	);
}

function renderErrorStatus(error: unknown) {
	return error instanceof Response ? error.status : 500;
}

/** A route's `ErrorBoundary` showing `error`, answering the document request with its status. */
export function RouteErrorBoundary(props: {
	status: number;
	error: unknown;
	component: RouteModule["ErrorBoundary"];
}) {
	if (isServer) httpStatus(props.status);

	const ErrorBoundary = dynamic(() => props.component);

	return <ErrorBoundary error={props.error} />;
}

/** Data of the closest route's loader: reading a key tracks the loader, the values are plain. Never destructure it. */
export function useLoaderData<T>(): SerializeFrom<T> {
	const id = useContext(RouteIdContext);
	if (!id) throw new Error("useLoaderData called outside of a page route");

	return useRouteLoaderData<T>(id) as SerializeFrom<T>;
}

/**
 * Data of the matched route with the given id ("root" for the root loader's), `undefined` if not matched.
 * Inside a route being navigated away from it keeps the last data until that route unmounts, as React
 * Router's leaving page keeps rendering its data.
 */
export function useRouteLoaderData<T>(
	id: string,
): SerializeFrom<T> | undefined {
	const matches = useMatches();
	const callerRouteId = useContext(RouteIdContext);
	let lastData: Record<string, unknown> | undefined;
	const data = () => {
		const all = matches();
		const match = all.find((candidate) => candidate.id === id);
		if (match) {
			lastData = match.data;
			return lastData;
		}

		const isCallerLeaving =
			callerRouteId !== null &&
			!all.some((candidate) => candidate.id === callerRouteId);

		return isCallerLeaving ? lastData : undefined;
	};

	return loaderDataView(data) as SerializeFrom<T>;
}

/** Loader data as an object whose top-level reads track `data`; nested values are the plain data. */
export function loaderDataView(
	data: () => Record<string, unknown> | undefined,
): Record<string, unknown> {
	return new Proxy({} as Record<string | symbol, unknown>, {
		get: (_, key) => data()?.[key as string],
		has: (_, key) => key in (data() ?? {}),
		ownKeys: () => Reflect.ownKeys(data() ?? {}),
		getOwnPropertyDescriptor: (_, key) => {
			const value = data();
			if (!value || !(key in value)) return undefined;

			return {
				enumerable: true,
				configurable: true,
				value: value[key as string],
			};
		},
	});
}

function noop() {}

/** `next` with every part deeply equal to `previous`'s kept as `previous`'s object. */
function sharedWithPrevious(previous: unknown, next: unknown): unknown {
	if (previous === next) return previous;
	const bothArrays = Array.isArray(previous) && Array.isArray(next);
	if (!bothArrays && !(isPlainObject(previous) && isPlainObject(next))) {
		return next;
	}

	const previousRecord = previous as Record<string, unknown>;
	const nextRecord = next as Record<string, unknown>;
	const keys = Object.keys(nextRecord);
	const shared: Record<string, unknown> = bothArrays
		? (new Array(keys.length) as unknown as Record<string, unknown>)
		: {};
	let isAllEqual = keys.length === Object.keys(previousRecord).length;
	for (const key of keys) {
		const value = sharedWithPrevious(previousRecord[key], nextRecord[key]);
		shared[key] = value;
		if (value !== previousRecord[key] || !(key in previousRecord)) {
			isAllEqual = false;
		}
	}

	return isAllEqual ? previous : shared;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null) return false;
	const prototype = Object.getPrototypeOf(value);

	return prototype === Object.prototype || prototype === null;
}

function isRedirectResponse() {
	const event = getRequestEvent() as
		| { response?: { status?: number } }
		| undefined;
	const status = event?.response?.status;

	return status !== undefined && status >= 300 && status < 400;
}

/** `window.__e2eLoaderData()`: the loader data by route id, which e2e helpers read like React Router's `__reactRouterDataRouter.state.loaderData`. */
function exposeLoaderDataToE2E(matches: Accessor<Match[]>) {
	(
		window as unknown as { __e2eLoaderData: () => Record<string, unknown> }
	).__e2eLoaderData = () =>
		Object.fromEntries(matches().map((match) => [match.id, match.data]));
}
