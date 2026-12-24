/**
 * `render` for browser tests of Solid components, the counterpart of `vitest-browser-react`'s: mounts the
 * component inside a memory router with fixed route matches and the logged in user, and returns Vitest locators for the document. Solid diagnostics printed while the test
 * runs fail it (`browser-test-setup.ts`).
 */
import {
	browserHistory,
	createRouter,
	memoryHistory,
	type RouteDefinition,
	useIsRouting,
} from "@solidjs/router";
import { type JSX, render as solidRender } from "@solidjs/web";
import { createEffect, createMemo, flush, Loading, Show } from "solid-js";
import { afterEach, expect } from "vitest";
import { page, utils } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { UserProvider } from "~/features/auth/core/user";
import { UserCardsProvider } from "~/features/user-card/UserCardsProvider";
import {
	type Match,
	RouteMatchesProvider,
	StaticMatchesProvider,
} from "~/modules/page-routes/matches";

interface RenderOptions {
	/** URL the memory router starts at, "/" by default. */
	path?: string;
	/** "browser" routes on the test page's own URL and history (`path` is then ignored), as `createBrowserRouter` did. */
	history?: "memory" | "browser";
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

	const matches = [staticMatch("root"), staticMatch("test")];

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
 * The matches are the real ones: they follow the location as it changes.
 */
export function renderRoutes(
	routes: RouteDefinition[],
	options: Pick<RenderOptions, "path" | "history" | "user"> = {},
) {
	return mount(routes, options, (props) => (
		<RouteMatchesProvider rootHandle={{}}>
			<Loading>{props.children}</Loading>
		</RouteMatchesProvider>
	));
}

/**
 * Mounts the component as a page whose data is still loading when a link leads to it, and follows the link: as in the
 * app, whose loading bar reads `useIsRouting()` too, its effects run before it is in the document (see `whenAttached`).
 */
export async function renderByNavigation(
	ui: () => JSX.Element,
	options: Omit<RenderOptions, "path" | "history"> = {},
) {
	const Wrapper = options.wrapper ?? ((props) => props.children);

	const screen = await renderRoutes(
		[
			{
				path: "/",
				component: (props: { children?: JSX.Element }) => {
					const isRouting = useIsRouting();
					createEffect(isRouting, () => {});

					return <>{props.children}</>;
				},
				children: [
					{ path: "/", component: () => <a href="/page">To the page</a> },
					{
						path: "/page",
						component: () => {
							const isLoaded = createMemo(async () => {
								await new Promise((resolve) => setTimeout(resolve, 20));
								return true;
							});

							return (
								<main>
									<Show when={isLoaded()}>
										<Wrapper>{ui()}</Wrapper>
									</Show>
								</main>
							);
						},
					},
				],
			},
		],
		options,
	);
	const link = screen.getByRole("link", { name: "To the page" });
	await link.click();
	await expect.element(link).not.toBeInTheDocument();

	return screen;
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

function staticMatch(id: string): Match {
	return { id, params: {}, handle: undefined, info: undefined };
}
