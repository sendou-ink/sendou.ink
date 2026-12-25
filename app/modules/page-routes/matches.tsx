/**
 * The matched pages, root to leaf: route id, params, pathname and the route module's `handle`. Created once by the
 * root layout ({@link RouteMatchesProvider}), whose parts read what the page declares of itself (breadcrumbs, nav item,
 * chat rooms, custom theme). Also the error boundaries of the root and of the pages having one.
 */
import { useLocation, useRouteMatches } from "@solidjs/router";
import { dynamic, httpStatus, isServer, type JSX } from "@solidjs/web";
import { isDeepEqual } from "remeda";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	Errored,
	mapArray,
	untrack,
	useContext,
} from "solid-js";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { patternParams } from "~/utils/route-patterns";
import type { PageRouteInfo, RouteModule } from "./page";

export interface Match {
	id: string;
	/** The params of the route's own pattern (its parents' included), not of the pages below it. */
	params: Record<string, string>;
	handle: SendouRouteHandle | undefined;
	/** `undefined` for the root. */
	info: PageRouteInfo | undefined;
}

const MatchesContext = createContext<Accessor<Match[]>>();

/** Provides the matched routes to the app, the root route first. */
export function RouteMatchesProvider(props: {
	rootHandle: SendouRouteHandle;
	children: JSX.Element;
}) {
	const routeMatches = useRouteMatches();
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

	const pageMatches = mapArray(pages, (info): Match => {
		const ownParams = createMemo(() => patternParams(info.pattern, params()), {
			equals: isDeepEqual,
		});
		const module = createMemo(
			() =>
				info.module
					? (info.module.peek() ?? info.module.preload().catch(neverSettles))
					: undefined,
			{ transparent: true },
		);

		return {
			id: info.id,
			get params() {
				return ownParams();
			},
			get handle() {
				return module()?.handle as SendouRouteHandle | undefined;
			},
			info,
		};
	});

	const rootMatch: Match = {
		id: "root",
		params: {},
		handle: props.rootHandle,
		info: undefined,
	};

	const matches = createMemo(() => [rootMatch, ...pageMatches()]);

	return <MatchesContext value={matches}>{props.children}</MatchesContext>;
}

/** Fixed matched routes, for components rendered outside the app (component tests, the docs site's showcase). */
export function StaticMatchesProvider(props: {
	matches: Match[];
	children: JSX.Element;
}) {
	return (
		<MatchesContext value={() => props.matches}>
			{props.children}
		</MatchesContext>
	);
}

/** The matched routes, root first. */
export function useMatches(): Accessor<Match[]> {
	return useContext(MatchesContext);
}

/**
 * Shows what its children throw while rendering in `component` (a route's `ErrorBoundary`) until the location
 * changes, with the status of a thrown `Response` (a query's `notFound()`) or else 500.
 */
export function RenderErrorBoundary(props: {
	component: RouteModule["ErrorBoundary"];
	children: JSX.Element;
}) {
	const location = useLocation();
	let shownError: { pathname: string; reset: () => void } | undefined;

	// here, as a memo or effect created at the top of a server-rendered fallback shifts its hydration keys
	createEffect(
		() => location.pathname,
		(pathname) => {
			// the navigation that led to the error lands here too
			if (!shownError || shownError.pathname === pathname) return;

			// set here as well: an error following another does not run the fallback again
			shownError.pathname = pathname;
			shownError.reset();
		},
		{ defer: true },
	);

	return (
		<Errored
			fallback={(error, reset) => {
				shownError = { pathname: untrack(() => location.pathname), reset };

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

/** A module that can't be loaded stays pending: read above the error boundaries it would halt the app, and `useDocumentLoadOnMissingChunk` loads the document. */
function neverSettles() {
	return new Promise<never>(() => {});
}

function renderErrorStatus(error: unknown) {
	return error instanceof Response ? error.status : 500;
}
