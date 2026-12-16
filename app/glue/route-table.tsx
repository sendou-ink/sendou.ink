/**
 * Turns the app's routes into Solid router definitions while keeping React Router's per-route
 * loader/action/handle/meta contract: `page()` wires a route module's `loader` (through its
 * `"use server"` remote module) into a cached `query` and preloads it on navigation and link intent.
 * The data itself is read top-down by the root layout, see `matches.tsx`.
 */
import {
	query,
	type RouteDefinition,
	type RoutePreloadFunc,
	type RouteSectionProps,
} from "@solidjs/router";
import type { Component } from "solid-js";
import type { RouteChatRoom } from "~/features/chat/chat-types";
import type { ClientAction } from "./client-action";
import { RouteScope } from "./matches";
import { loadForPage, registerLoaderQuery } from "./page-path";
import type { RemoteActionInput, RemoteLoaderInput } from "./types";

/** A page: given the router's route props, its `params` typed by its own pattern (`RouteProps<"/a/:slug">`). */
type PageComponent = Component<RouteSectionProps<unknown, any>>;

export type RouteModule = {
	default: PageComponent;
	handle?: unknown;
	meta?: unknown;
	/** Renders in place of the route when its loader or one below it threw, as React Router's `ErrorBoundary` export. */
	ErrorBoundary?: Component<{ error: unknown }>;
	/** Runs in place of the action for fetcher submissions, as React Router's `clientAction` export. */
	clientAction?: ClientAction;
};

/** @internal */
export type LazyRouteModule = (() => Promise<RouteModule>) & {
	preload: () => Promise<RouteModule>;
	peek: () => RouteModule | undefined;
};

type RemoteModule = {
	load?: (input: RemoteLoaderInput) => Promise<unknown>;
	act?: (input: RemoteActionInput) => Promise<unknown>;
};

/** Which search params a route's loader reads: none, all, or the given keys. */
export type LoaderSearch = "none" | "all" | { keys: readonly string[] };

export interface PageRouteInfo {
	id: string;
	/** The full path pattern of the route, parents included. */
	pattern: string;
	module?: LazyRouteModule;
	/** The route's cached loader `query`, `key` being its name the query keys start with. */
	loaderQuery?: ((input: RemoteLoaderInput) => Promise<unknown>) & {
		key: string;
		keyFor: (input: RemoteLoaderInput) => string;
	};
	/** The route's loader server function, which `loaderQuery` caches. */
	load?: (input: RemoteLoaderInput) => Promise<unknown>;
	act?: (input: RemoteActionInput) => Promise<unknown>;
	search: LoaderSearch;
	/** An index route (React Router's `index()`), whose forms post to `?index`. */
	index?: boolean;
	/** The catch-all route of URLs no page matches, rendering the root's 404. */
	notFound?: boolean;
	chatRooms?: PageOptions["chatRooms"];
}

declare module "@solidjs/router" {
	interface RouteInfo {
		page?: PageRouteInfo;
	}
}

interface PageOptions {
	id: string;
	path?: string;
	pattern: string;
	module: LazyRouteModule;
	component: PageComponent;
	remote?: RemoteModule;
	/** Starts the queries the page reads (`void queries.article(params.slug)`) on navigation and link intent, alongside its module. */
	preload?: RoutePreloadFunc;
	search?: LoaderSearch;
	/**
	 * Reads the chat rooms the page surfaces (`queries.x(params.id)`), the chat's counterpart of a loader's `chatRooms`
	 * for a page whose data comes from queries, preloaded with the page. Read by the chat outside the page, so it must
	 * not throw.
	 */
	chatRooms?: (params: Record<string, string>) => Promise<RouteChatRoom[]>;
	index?: boolean;
	/** The module exports an `ErrorBoundary` (render errors of the route and below show in it). */
	errorBoundary?: boolean;
	children?: RouteDefinition[];
}

/** A page route whose module is ported to Solid. */
export function page(options: PageOptions): RouteDefinition {
	const info: PageRouteInfo = {
		id: options.id,
		pattern: options.pattern,
		module: options.module,
		loaderQuery: options.remote?.load
			? query(options.remote.load, options.id)
			: undefined,
		load: options.remote?.load,
		act: options.remote?.act,
		search: options.search ?? "all",
		index: options.index,
		chatRooms: options.chatRooms,
	};
	registerLoaderQuery(options.remote?.load, options.id);
	const RouteComponent = options.component;

	return {
		path: options.path,
		info: { page: info },
		children: options.children,
		preload: (args) => {
			const { params, location } = args;
			void options.module.preload();
			options.preload?.(args);
			void options.chatRooms?.(params as Record<string, string>);
			const loaderQuery = info.loaderQuery;
			if (loaderQuery) {
				void loadForPage(`${location.pathname}${location.search}`, () =>
					loaderQuery(loaderInput(info, params, location.search)),
				);
			}
		},
		component: (props: RouteSectionProps) => (
			<RouteScope
				id={info.id}
				module={options.module.peek}
				errorBoundary={options.errorBoundary}
			>
				<RouteComponent
					params={props.params}
					location={props.location}
					data={props.data}
				>
					{props.children}
				</RouteComponent>
			</RouteScope>
		),
	};
}

const EMPTY_ROUTE_MODULE: RouteModule = { default: () => null };
const EMPTY_LAZY_ROUTE_MODULE: LazyRouteModule = Object.assign(
	() => Promise.resolve(EMPTY_ROUTE_MODULE),
	{
		preload: () => Promise.resolve(EMPTY_ROUTE_MODULE),
		peek: () => EMPTY_ROUTE_MODULE,
	},
);

/** A component-less index route of a page whose loader redirects, navigated to in-app as React Router does; renders nothing. */
export function loaderOnlyPage(
	options: Omit<PageOptions, "module" | "component">,
): RouteDefinition {
	return page({
		...options,
		module: EMPTY_LAZY_ROUTE_MODULE,
		component: () => null,
	});
}

/** The search params a route's loader reads, the `loader: true` params of its definitions (several for a loader reading more than one). */
export function searchKeys(
	...definitions: Array<{
		keys: string[];
		shape: Record<string, { loader: boolean }>;
	}>
): LoaderSearch {
	return {
		keys: [
			...new Set(
				definitions.flatMap((definition) =>
					definition.keys.filter((key) => definition.shape[key].loader),
				),
			),
		],
	};
}

/** The route of every URL no page matches: renders the root error boundary's 404, as React Router does. */
export function notFound(): RouteDefinition {
	return {
		path: "*404",
		info: {
			page: {
				id: "not-found",
				pattern: "/*404",
				search: "none",
				notFound: true,
			},
		},
		component: () => null,
	};
}

/** The revalidation key of a route's loader (every input of it), for a mutation to refresh the route's loader data. */
export function loaderRevalidationKey(routeId: string) {
	// the router splits keys at commas, which the input's JSON has: a prefix ending before it
	return `${routeId}[`;
}

/** The input the route's loader is called with on the page of the given params and search. */
export function loaderInput(
	info: Pick<PageRouteInfo, "pattern" | "search">,
	allParams: Record<string, string | undefined>,
	search: string,
): RemoteLoaderInput {
	const params: Record<string, string> = {};
	for (const name of patternParamNames(info.pattern)) {
		const value = allParams[name];
		if (value !== undefined) params[name] = value;
	}

	return {
		params,
		pathname: fillPattern(info.pattern, params),
		search: loaderSearch(info.search, search),
	};
}

function patternParamNames(pattern: string) {
	return [...pattern.matchAll(/:([A-Za-z0-9_]+)\??/g)].map((match) => match[1]);
}

function fillPattern(pattern: string, params: Record<string, string>) {
	const filled = pattern
		.split("/")
		.map((segment) => {
			const param = segment.match(/^:([A-Za-z0-9_]+)(\?)?$/);
			if (!param) return segment;

			const value = params[param[1]];
			return value === undefined ? null : encodeURIComponent(value);
		})
		.filter((segment) => segment !== null)
		.join("/");

	return filled === "" ? "/" : filled;
}

function loaderSearch(spec: LoaderSearch, search: string) {
	if (spec === "none") return "";
	if (spec === "all") return normalizeSearch(new URLSearchParams(search));

	const all = new URLSearchParams(search);
	const picked = new URLSearchParams();
	for (const key of spec.keys) {
		for (const value of all.getAll(key)) picked.append(key, value);
	}

	return normalizeSearch(picked);
}

function normalizeSearch(searchParams: URLSearchParams) {
	searchParams.delete("__error");
	searchParams.delete("__success");
	searchParams.sort();
	const asString = searchParams.toString();

	return asString ? `?${asString}` : "";
}
