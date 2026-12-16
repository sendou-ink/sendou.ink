/**
 * `render` for browser tests of Solid components, the counterpart of `vitest-browser-react`'s: mounts the
 * component inside a memory router with fixed route matches (root data and the page's loader data) and the
 * logged in user, and returns Vitest locators for the document. Solid diagnostics printed while the test
 * runs fail it (`browser-test-setup.ts`).
 */
import {
	browserHistory,
	createRouter,
	memoryHistory,
	type RouteDefinition,
} from "@solidjs/router";
import { type JSX, render as solidRender } from "@solidjs/web";
import { flush, Loading } from "solid-js";
import { afterEach } from "vitest";
import { page, utils } from "vitest/browser";
import { UserProvider } from "~/features/auth/core/user";
import { UserCardsProvider } from "~/features/user-card/UserCardsProvider";
import {
	type Match,
	RouteMatchesProvider,
	StaticMatchesProvider,
} from "~/glue/matches";
import type { LoggedInUser } from "~/root-loader.server";

interface RenderOptions {
	/** URL the memory router starts at, "/" by default. */
	path?: string;
	/** "browser" routes on the test page's own URL and history (`path` is then ignored), as `createBrowserRouter` did. */
	history?: "memory" | "browser";
	/** Loader data of the page route, what `useLoaderData()` returns. */
	loaderData?: Record<string, unknown>;
	/** Id of the page route, for `useRouteLoaderData(id)`. */
	routeId?: string;
	/** Root loader data, what `useRouteLoaderData("root")` returns. */
	rootData?: Record<string, unknown>;
	user?: LoggedInUser;
	/** Wraps the component, e.g. in a context provider. */
	wrapper?: (props: { children: JSX.Element }) => JSX.Element;
}

const mounted: Array<() => void> = [];

afterEach(() => {
	for (const dispose of mounted.splice(0)) dispose();
});

/** Mounts the component into the document. */
export function render(ui: () => JSX.Element, options: RenderOptions = {}) {
	const Wrapper = options.wrapper ?? ((props) => props.children);

	const matches: Match[] = [
		staticMatch("root", options.rootData ?? { user: options.user }),
		staticMatch(options.routeId ?? "test", options.loaderData),
	];

	return mount(
		[{ path: "/*rest", component: () => <Wrapper>{ui()}</Wrapper> }],
		options,
		(props) => (
			<StaticMatchesProvider matches={matches}>
				{props.children}
			</StaticMatchesProvider>
		),
	);
}

/**
 * Mounts a route tree into the document instead of one component, e.g. to test navigating between routes.
 * The matches are the real ones: the loader queries of `page()` routes run as the location changes.
 */
export function renderRoutes(
	routes: RouteDefinition[],
	options: Pick<RenderOptions, "path" | "history" | "rootData" | "user"> = {},
) {
	return mount(routes, options, (props) => (
		<RouteMatchesProvider
			rootData={options.rootData ?? { user: options.user }}
			rootHandle={{}}
		>
			<Loading>{props.children}</Loading>
		</RouteMatchesProvider>
	));
}

async function mount(
	routes: RouteDefinition[],
	options: RenderOptions,
	MatchesProvider: (props: { children: JSX.Element }) => JSX.Element,
) {
	const container = document.body.appendChild(document.createElement("div"));
	const Router = createRouter({
		routes,
		history:
			options.history === "browser"
				? browserHistory()
				: memoryHistory(options.path ?? "/"),
	});

	const dispose = solidRender(
		() => (
			<UserProvider user={options.user}>
				<UserCardsProvider>
					<Router>
						{(props) => <MatchesProvider>{props.children}</MatchesProvider>}
					</Router>
				</UserCardsProvider>
			</UserProvider>
		),
		container,
	);
	flush();
	await Promise.resolve();
	flush();

	const unmount = () => {
		dispose();
		container.remove();
	};
	mounted.push(unmount);

	return {
		container,
		baseElement: document.body,
		locator: page.elementLocator(container),
		unmount,
		...utils.getElementLocatorSelectors(document.body),
	};
}

function staticMatch(
	id: string,
	data: Record<string, unknown> | undefined,
): Match {
	return {
		id,
		pathname: "/",
		params: {},
		handle: undefined,
		module: undefined,
		data,
		loaderData: data,
		error: undefined,
		info: undefined,
	};
}
