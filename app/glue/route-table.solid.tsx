/**
 * Turns the app's routes into Solid router definitions while keeping React Router's per-route
 * loader/action/handle/meta contract: `page()` wires a route module's `loader` (through its
 * `"use server"` remote module) into a cached `query` and preloads it on navigation and link intent.
 * The data itself is read top-down by the root layout, see `matches.solid.tsx`.
 */
import { query, type RouteDefinition } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import type { Component, ParentComponent } from "solid-js";
import type { ClientAction } from "./client-action.solid";
import { RouteScope } from "./matches.solid";
import type { RemoteActionInput, RemoteLoaderInput } from "./types";

export type RouteModule = {
	default: ParentComponent;
	handle?: unknown;
	meta?: unknown;
	/** Renders in place of the route when its loader or one below it threw, as React Router's `ErrorBoundary` export. */
	ErrorBoundary?: Component<{ error: unknown }>;
	/** Runs in place of the action for fetcher submissions, as React Router's `clientAction` export. */
	clientAction?: ClientAction;
};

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
	/** The loader is called with the page's whole path rather than the part its route matched (refetching on every child route). */
	pagePath?: boolean;
	/** An index route (React Router's `index()`), whose forms post to `?index`. */
	index?: boolean;
	/** The catch-all route of URLs no page matches, rendering the root's 404. */
	notFound?: boolean;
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
	component: ParentComponent;
	remote?: RemoteModule;
	search?: LoaderSearch;
	/** The loader reads the page's whole path, e.g. to redirect to one of its child routes. */
	pagePath?: boolean;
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
		pagePath: options.pagePath,
		index: options.index,
	};
	const RouteComponent = options.component;

	return {
		path: options.path,
		info: { page: info },
		children: options.children,
		preload: ({ params, location }) => {
			void options.module.preload();
			if (info.loaderQuery) {
				void info.loaderQuery(
					loaderInput(info, params, location.pathname, location.search),
				);
			}
		},
		component: (props: { children?: JSX.Element }) => (
			<RouteScope
				id={info.id}
				module={options.module.peek}
				errorBoundary={options.errorBoundary}
			>
				<RouteComponent>{props.children}</RouteComponent>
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

/** The search params a route's loader reads, the `loader: true` params of its definition. */
export function searchKeys(definition: {
	keys: string[];
	shape: Record<string, { loader: boolean }>;
}): LoaderSearch {
	return {
		keys: definition.keys.filter((key) => definition.shape[key].loader),
	};
}

/** A route not yet ported to Solid: renders a notice in the layout. */
export function placeholder(options: {
	id: string;
	path?: string;
	pattern?: string;
	children?: RouteDefinition[];
}): RouteDefinition {
	return {
		path: options.path,
		info: {
			page: {
				id: options.id,
				pattern: options.pattern ?? options.path ?? "",
				search: "none",
			},
		},
		children: options.children,
		component: (props: { children?: JSX.Element }) => (
			<>
				<main data-testid="unported-route" style={{ padding: "1rem" }}>
					Not yet available in this build ({options.id})
				</main>
				{props.children}
			</>
		),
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

/** The input the route's loader is called with on the page of the given params, path and search. */
export function loaderInput(
	info: Pick<PageRouteInfo, "pattern" | "search" | "pagePath">,
	allParams: Record<string, string | undefined>,
	pagePathname: string,
	search: string,
): RemoteLoaderInput {
	const params: Record<string, string> = {};
	for (const name of patternParamNames(info.pattern)) {
		const value = allParams[name];
		if (value !== undefined) params[name] = value;
	}

	return {
		params,
		pathname: info.pagePath ? pagePathname : fillPattern(info.pattern, params),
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
