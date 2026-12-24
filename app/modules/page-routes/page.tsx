/**
 * The app's pages as Solid router definitions: `page()` makes one of a route module, carrying along what the layout
 * and the server need to know of the matched pages outside the router (`handle`, chat rooms, custom theme, the full
 * pattern), read through `useMatches()` of `matches.tsx`.
 */
import type {
	Location,
	RouteDefinition,
	RoutePreloadFunc,
	RouteSectionProps,
} from "@solidjs/router";
import type { Component } from "solid-js";
import type { CustomTheme } from "~/db/tables-json";
import type { RouteChatRoom } from "~/features/chat/chat-types";
import { RenderErrorBoundary } from "./matches";

/** A page: given the router's route props, its `params` typed by its own pattern (`RouteProps<"/vods/:id">`). */
type PageComponent = Component<RouteSectionProps<unknown, any>>;

export type RouteModule = {
	default: PageComponent;
	handle?: unknown;
	/** Renders in place of the route when it or a page below it threw, for a `page()` with `errorBoundary`. */
	ErrorBoundary?: Component<{ error: unknown }>;
};

/** @internal */
export type LazyRouteModule = (() => Promise<RouteModule>) & {
	preload: () => Promise<RouteModule>;
	peek: () => RouteModule | undefined;
};

export interface PageRouteInfo {
	id: string;
	/** The full path pattern of the route, parents included. */
	pattern: string;
	module?: LazyRouteModule;
	/** The catch-all route of URLs no page matches, showing the root error boundary's 404. */
	notFound?: boolean;
	bare?: PageOptions["bare"];
	chatRooms?: PageOptions["chatRooms"];
	customTheme?: PageOptions["customTheme"];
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
	/**
	 * Renders the page alone on a transparent body: no layout, ads, chat or other providers.
	 * For pages embedded elsewhere, e.g. broadcast overlays in OBS. Entering and leaving one loads the document.
	 */
	bare?: boolean;
	/** Starts the queries the page reads (`void queries.vodDetails(params.id)`) on navigation and link intent, alongside its module. */
	preload?: RoutePreloadFunc;
	/**
	 * Reads the chat rooms the page surfaces (`queries.x(params.id)`), preloaded with the page. Read by the chat outside
	 * the page, so it must not throw.
	 */
	chatRooms?: (
		params: Record<string, string>,
		location: Location,
	) => Promise<RouteChatRoom[]>;
	/** Reads the custom theme of the user or team the page is about (`queries.x(params.id)`). Read by the document outside the page. */
	customTheme?: (
		params: Record<string, string>,
	) => Promise<CustomTheme | null | undefined>;
	/** The module exports an `ErrorBoundary`, which shows what the route or a page below it throws. */
	errorBoundary?: boolean;
	children?: RouteDefinition[];
}

/** A page route. */
export function page(options: PageOptions): RouteDefinition {
	const info: PageRouteInfo = {
		id: options.id,
		pattern: options.pattern,
		module: options.module,
		bare: options.bare,
		chatRooms: options.chatRooms,
		customTheme: options.customTheme,
	};

	return {
		path: options.path,
		info: { page: info },
		children: options.children,
		preload: (args) => {
			void options.module.preload();
			options.preload?.(args);
			void options.chatRooms?.(
				args.params as Record<string, string>,
				args.location,
			);
		},
		component: options.errorBoundary
			? withErrorBoundary(options)
			: options.component,
	};
}

/** The route of every URL no page matches, for which the app shows its 404 page. */
export function notFound(): RouteDefinition {
	return {
		path: "*404",
		info: { page: { id: "not-found", pattern: "/*404", notFound: true } },
		component: () => null,
	};
}

function withErrorBoundary({
	module,
	component: RouteComponent,
}: PageOptions): PageComponent {
	return (props) => (
		<RenderErrorBoundary component={module.peek()?.ErrorBoundary}>
			<RouteComponent
				params={props.params}
				location={props.location}
				data={props.data}
			>
				{props.children}
			</RouteComponent>
		</RenderErrorBoundary>
	);
}
