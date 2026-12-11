/**
 * The matched routes, root to leaf, the Solid side of React Router's `useMatches()`: route id, params,
 * pathname, the route module's `handle` and its loader data. Created once by the root layout
 * ({@link RouteMatchesProvider}) so the layout (breadcrumbs, nav item, meta tags) and the pages read
 * the same loader data. Each route's data is an async memo over its cached loader `query`, so a
 * pending one holds the navigation until it lands; the data itself is plain, not a store.
 */
import { useLocation, useRouteMatches } from "@solidjs/router";
import { httpStatus, isServer, type JSX } from "@solidjs/web";
import { isDeepEqual } from "remeda";
import {
	type Accessor,
	createContext,
	createMemo,
	mapArray,
	Show,
	useContext,
} from "solid-js";
import type { SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	loaderInput,
	type PageRouteInfo,
	type RouteModule,
} from "./route-table.solid";
import type { RouteErrorValue } from "./types";

export interface Match {
	id: string;
	/** The route's own path, its pattern filled with the params. */
	pathname: string;
	params: Record<string, string>;
	handle: SendouRouteHandle | undefined;
	module: RouteModule | undefined;
	/** The route's loader data (plain, replaced on revalidation); `undefined` for routes without a loader. */
	data: Record<string, unknown> | undefined;
	/** Same as `data`, the name React Router's matches use. */
	loaderData: Record<string, unknown> | undefined;
	info: PageRouteInfo | undefined;
}

const MatchesContext = createContext<Accessor<Match[]>>();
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
		const input = createMemo(
			() => loaderInput(info, params(), location.search),
			{
				equals: isDeepEqual,
			},
		);
		const loaderQuery = info.loaderQuery;
		const data = loaderQuery
			? createMemo(
					() => loaderQuery(input()) as Promise<Record<string, unknown>>,
				)
			: undefined;
		const module = createMemo(
			() =>
				info.module ? (info.module.peek() ?? info.module.preload()) : undefined,
			{ transparent: true },
		);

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
				return data?.();
			},
			get loaderData() {
				return data?.();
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
		info: undefined,
	};

	const matches = createMemo(() => [rootMatch, ...pageMatches()]);

	return <MatchesContext value={matches}>{props.children}</MatchesContext>;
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

/** Renders a page route: knows which route it is for {@link useLoaderData} and shows its loader's error status. */
export function RouteScope(props: { id: string; children: JSX.Element }) {
	const matches = useMatches();
	const routeError = () =>
		(
			matches().find((match) => match.id === props.id)?.data as
				| Partial<RouteErrorValue>
				| undefined
		)?.__routeError;

	return (
		<RouteIdContext value={props.id}>
			<Show
				when={!routeError()}
				fallback={<RouteErrorView status={routeError()?.status ?? 500} />}
			>
				{props.children}
			</Show>
		</RouteIdContext>
	);
}

function RouteErrorView(props: { status: number }) {
	if (isServer) httpStatus(props.status);

	return (
		<main data-testid="route-error">
			<h2>{props.status}</h2>
		</main>
	);
}

/** Data of the closest route's loader: reading a key tracks the loader, the values are plain. Never destructure it. */
export function useLoaderData<T>(): SerializeFrom<T> {
	const id = useContext(RouteIdContext);
	if (!id) throw new Error("useLoaderData called outside of a page route");

	return useRouteLoaderData<T>(id) as SerializeFrom<T>;
}

/** Data of the matched route with the given id ("root" for the root loader's), `undefined` if not matched. */
export function useRouteLoaderData<T>(
	id: string,
): SerializeFrom<T> | undefined {
	const matches = useMatches();
	const data = () => matches().find((match) => match.id === id)?.data;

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
