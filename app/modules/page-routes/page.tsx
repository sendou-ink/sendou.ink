/**
 * The app's pages as Solid router definitions: `page()` makes one of a route file, carrying along what the layout
 * and the server need to know of the matched pages outside the router (chat rooms, custom theme, the full pattern),
 * read through `useMatches()` of `matches.tsx`. A page declares it in the `info` of its `route` export, or if it needs
 * the page's code in an export of its own (`breadcrumb`).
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
import type { PagePreloadedGameNamespace } from "~/modules/i18n/config";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { RenderErrorBoundary } from "./matches";

/** A page: given the router's route props, its `params` typed by its own pattern (`RouteProps<"/vods/:id">`). */
type PageComponent = Component<RouteSectionProps<unknown, any>>;

export type RouteModule = {
	default: PageComponent;
	breadcrumb?: RouteBreadcrumb;
	/** Renders in place of the route when it or a page below it threw. */
	ErrorBoundary?: Component<{ error: unknown }>;
};

/** @internal */
export type LazyRouteModule = (() => Promise<RouteModule>) & {
	preload: () => Promise<RouteModule>;
	peek: () => RouteModule | undefined;
};

/** What a page declares of itself in the `info` of its `route` export. */
interface PageDeclaration {
	/**
	 * Renders the page alone on a transparent body: no layout, ads, chat or other providers.
	 * For pages embedded elsewhere, e.g. broadcast overlays in OBS. Entering and leaving one loads the document.
	 */
	bare?: boolean;
	/** A page with pages below it that is also shown by itself, at its own path. Otherwise that path is a 404 without an `_index` page. */
	standalone?: boolean;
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
	/** The header offers the scanner's capture on this page even if this browser never captured before. */
	showScanner?: boolean;
	/** In-game names the page shows, preloaded with the document. Weapons and `game-misc` always are. */
	preloadGameNames?: PagePreloadedGameNamespace[];
}

export interface PageRouteInfo extends Omit<PageDeclaration, "standalone"> {
	id: string;
	/** The full path pattern of the route, parents included. */
	pattern: string;
	module?: LazyRouteModule;
	/** The catch-all route of URLs no page matches, showing the root error boundary's 404. */
	notFound?: boolean;
}

declare module "@solidjs/router" {
	interface RouteInfo extends PageDeclaration {
		page?: PageRouteInfo;
	}
}

interface PageOptions extends PageDeclaration {
	id: string;
	path?: string;
	pattern: string;
	module: LazyRouteModule;
	component: PageComponent;
	preload?: RoutePreloadFunc;
	/** The module exports an `ErrorBoundary`, which shows what the route or a page below it throws. */
	errorBoundary?: boolean;
	children?: RouteDefinition[];
}

export function page(options: PageOptions): RouteDefinition {
	const info: PageRouteInfo = {
		id: options.id,
		pattern: options.pattern,
		module: options.module,
		bare: options.bare,
		chatRooms: options.chatRooms,
		customTheme: options.customTheme,
		showScanner: options.showScanner,
		preloadGameNames: options.preloadGameNames,
	};

	return {
		path: options.path,
		info: { page: info },
		children: options.standalone
			? [...(options.children ?? []), { path: "/" }]
			: options.children,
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
