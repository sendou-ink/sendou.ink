/**
 * `render` for browser tests of Solid components, the counterpart of `vitest-browser-react`'s: mounts the
 * component inside a memory router with fixed route matches (root data and the page's loader data) and the
 * logged in user, and returns Vitest locators for the document. Solid diagnostics printed while the test
 * runs fail it (`browser-test-setup.solid.ts`).
 */
import { createRouter, memoryHistory } from "@solidjs/router";
import { type JSX, render as solidRender } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach } from "vitest";
import { page, utils } from "vitest/browser";
import { UserProvider } from "~/features/auth/core/user";
import { type Match, StaticMatchesProvider } from "~/glue/matches.solid";
import type { LoggedInUser } from "~/root-loader.server";

interface RenderOptions {
	/** URL the memory router starts at, "/" by default. */
	path?: string;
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
export async function render(
	ui: () => JSX.Element,
	options: RenderOptions = {},
) {
	const container = document.body.appendChild(document.createElement("div"));
	const matches: Match[] = [
		staticMatch("root", options.rootData ?? { user: options.user }),
		staticMatch(options.routeId ?? "test", options.loaderData),
	];
	const Wrapper = options.wrapper ?? ((props) => props.children);
	const Router = createRouter({
		routes: [{ path: "/*rest", component: () => <Wrapper>{ui()}</Wrapper> }],
		history: memoryHistory(options.path ?? "/"),
	});

	const dispose = solidRender(
		() => (
			<StaticMatchesProvider matches={matches}>
				<UserProvider user={options.user}>
					<Router />
				</UserProvider>
			</StaticMatchesProvider>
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
		info: undefined,
	};
}
