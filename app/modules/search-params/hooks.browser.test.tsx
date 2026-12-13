import { type Navigator, useNavigate } from "@solidjs/router";
import type { ParentComponent } from "solid-js";
import * as v from "valibot";
import { afterEach, describe, expect, test } from "vitest";
import { type LazyRouteModule, page, searchKeys } from "~/glue/route-table";
import { renderRoutes } from "~/utils/test-render";
import { useSearchParam, useSearchParamsTyped } from "./hooks";
import * as SearchParams from "./search-params";
import { SP } from "./search-params";

const definition = SearchParams.define({
	page: SP.param(v.pipe(v.number(), v.integer(), v.minValue(1)), {
		default: 1,
		loader: true,
	}),
	filters: SP.json(v.object({ q: v.string() }), {
		default: { q: "" },
		loader: true,
		resets: ["page"],
	}),
	view: SP.param(v.picklist(["list", "grid"]), {
		default: "list",
		loader: false,
	}),
	other: SP.param(v.number(), { default: 0, loader: false }),
	tag: SP.param(v.nullable(v.string()), { loader: true }),
});

let loaderCalls = 0;
let viewRenders = 0;
let loaderGate: Promise<void> | null = null;
let routeCount = 0;
let navigate: Navigator;

function TestComponent() {
	const [params, setParams] = useSearchParamsTyped(definition);
	navigate = useNavigate();

	return (
		<div>
			<div data-testid="page">{params().page}</div>
			<div data-testid="view">{params().view}</div>
			<div data-testid="q">{params().filters.q}</div>
			<button type="button" onClick={() => setParams({ view: "grid" })}>
				set view
			</button>
			<button type="button" onClick={() => setParams({ page: 5 })}>
				set page
			</button>
			<button type="button" onClick={() => setParams({ page: 1 })}>
				reset page
			</button>
			<button
				type="button"
				onClick={() => setParams({ filters: { q: "hello" } })}
			>
				set filters
			</button>
			<button
				type="button"
				onClick={() => setParams({ view: "grid", page: 2 })}
			>
				mixed batch
			</button>
			<button type="button" onClick={() => setParams({ other: 9 })}>
				set other
			</button>
			<div data-testid="tag">{params().tag ?? "none"}</div>
			<button type="button" onClick={() => setParams({ tag: "new" })}>
				set tag
			</button>
			<ViewOnly />
		</div>
	);
}

function ViewOnly() {
	const [view] = useSearchParam(definition, "view");
	const renderView = () => {
		viewRenders++;
		return view();
	};

	return <div data-testid="view-only">{renderView()}</div>;
}

async function renderTestRouter() {
	loaderCalls = 0;
	viewRenders = 0;

	// a route id of its own per test, the loader query caches by it
	const id = `search-params-test-${++routeCount}`;
	const screen = await renderRoutes(
		[
			page({
				id,
				path: "/*rest",
				pattern: "/*rest",
				module: routeModule(TestComponent),
				component: TestComponent,
				remote: {
					load: async () => {
						loaderCalls++;
						await loaderGate;
						return null;
					},
				},
				search: searchKeys(definition),
			}),
		],
		{ history: "browser" },
	);
	// the page shows once its loader has answered
	await expect.element(screen.getByTestId("page")).toBeInTheDocument();

	return {
		screen,
		router: {
			navigate: (to: string, options?: { replace?: boolean }) =>
				navigate(to, options),
		},
	};
}

function routeModule(component: ParentComponent): LazyRouteModule {
	const module = { default: component };

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}

function currentSearchParams() {
	return new URLSearchParams(window.location.search);
}

function holdLoaders() {
	let release = () => {};
	loaderGate = new Promise((resolve) => {
		release = resolve;
	});

	return () => {
		loaderGate = null;
		release();
	};
}

afterEach(() => {
	loaderGate = null;
	window.history.replaceState(null, "", window.location.pathname);
});

describe("useSearchParamsTyped", () => {
	test("loader: false writes update the URL without running loaders", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("view")).toHaveTextContent("list");
		const initialLoaderCalls = loaderCalls;

		await screen.getByRole("button", { name: "set view" }).click();

		await expect.element(screen.getByTestId("view")).toHaveTextContent("grid");
		expect(currentSearchParams().get("view")).toBe("grid");
		expect(loaderCalls).toBe(initialLoaderCalls);
	});

	test("loader: true writes navigate and run loaders", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		const initialLoaderCalls = loaderCalls;

		await screen.getByRole("button", { name: "set page", exact: true }).click();

		await expect.element(screen.getByTestId("page")).toHaveTextContent("5");
		expect(currentSearchParams().get("page")).toBe("5");
		await expect.poll(() => loaderCalls).toBeGreaterThan(initialLoaderCalls);
	});

	test("a mixed batch carries both changes in one navigation", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");

		await screen.getByRole("button", { name: "mixed batch" }).click();

		await expect.element(screen.getByTestId("page")).toHaveTextContent("2");
		await expect.element(screen.getByTestId("view")).toHaveTextContent("grid");
		expect(currentSearchParams().get("page")).toBe("2");
		expect(currentSearchParams().get("view")).toBe("grid");
	});

	test("writes merge: params outside the batch are preserved", async () => {
		const { screen } = await renderTestRouter();
		window.history.replaceState(null, "", "?unrelated=yes&page=5");

		await screen.getByRole("button", { name: "set view" }).click();

		await expect.element(screen.getByTestId("view")).toHaveTextContent("grid");
		expect(currentSearchParams().get("unrelated")).toBe("yes");
		expect(currentSearchParams().get("page")).toBe("5");
	});

	test("values equal to their default are removed from the URL", async () => {
		const { screen, router } = await renderTestRouter();
		router.navigate(`${window.location.pathname}?page=5`, { replace: true });
		await expect.element(screen.getByTestId("page")).toHaveTextContent("5");

		await screen.getByRole("button", { name: "reset page" }).click();

		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		expect(currentSearchParams().has("page")).toBe(false);
	});

	test("declared resets reset other params on write", async () => {
		const { screen, router } = await renderTestRouter();
		router.navigate(`${window.location.pathname}?page=5`, { replace: true });
		await expect.element(screen.getByTestId("page")).toHaveTextContent("5");

		await screen.getByRole("button", { name: "set filters" }).click();

		await expect.element(screen.getByTestId("q")).toHaveTextContent("hello");
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		expect(currentSearchParams().has("page")).toBe(false);
	});

	test("values reflect a write while its navigation is still loading", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		const releaseLoaders = holdLoaders();

		await screen.getByRole("button", { name: "set page", exact: true }).click();

		await expect.element(screen.getByTestId("page")).toHaveTextContent("5");
		expect(currentSearchParams().has("page")).toBe(false);

		releaseLoaders();
		await expect.poll(() => currentSearchParams().get("page")).toBe("5");
	});

	test("writes made while a navigation is loading build on it", async () => {
		const { screen } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
		const releaseLoaders = holdLoaders();

		await screen.getByRole("button", { name: "set page", exact: true }).click();
		await screen.getByRole("button", { name: "set tag" }).click();
		await screen.getByRole("button", { name: "set other" }).click();
		releaseLoaders();

		await expect.poll(() => currentSearchParams().get("page")).toBe("5");
		expect(currentSearchParams().get("tag")).toBe("new");
		expect(currentSearchParams().get("other")).toBe("9");
		await expect.element(screen.getByTestId("tag")).toHaveTextContent("new");
	});

	test("external navigation syncs the params", async () => {
		const { screen, router } = await renderTestRouter();
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");

		router.navigate(`${window.location.pathname}?page=7`);

		await expect.element(screen.getByTestId("page")).toHaveTextContent("7");
	});
});

describe("useSearchParam", () => {
	test("rerenders only when the subscribed param changes", async () => {
		const { screen } = await renderTestRouter();
		await expect
			.element(screen.getByTestId("view-only"))
			.toHaveTextContent("list");
		const initialViewRenders = viewRenders;

		await screen.getByRole("button", { name: "set other" }).click();
		await expect.poll(() => currentSearchParams().get("other")).toBe("9");

		expect(viewRenders).toBe(initialViewRenders);

		await screen.getByRole("button", { name: "set view" }).click();
		await expect
			.element(screen.getByTestId("view-only"))
			.toHaveTextContent("grid");
		expect(viewRenders).toBeGreaterThan(initialViewRenders);
	});
});

describe("navigating to another route", () => {
	test("the leaving route keeps its params until it unmounts", async () => {
		const originalHref = window.location.href;
		const renderedViews: string[] = [];

		function ViewRecorder() {
			const [view] = useSearchParam(definition, "view");
			navigate = useNavigate();
			const recordedView = () => {
				renderedViews.push(view());
				return view();
			};

			return <div data-testid="recorded-view">{recordedView()}</div>;
		}

		window.history.replaceState(null, "", "/search-params-test-a?view=grid");

		try {
			const screen = await renderRoutes(
				[
					{ path: "/search-params-test-a", component: ViewRecorder },
					{
						path: "/search-params-test-b",
						component: () => <div data-testid="other-route">other</div>,
					},
				],
				{ history: "browser" },
			);
			await expect
				.element(screen.getByTestId("recorded-view"))
				.toHaveTextContent("grid");

			navigate("/search-params-test-b");
			await expect.element(screen.getByTestId("other-route")).toBeVisible();

			expect(renderedViews).not.toContain("list");
		} finally {
			window.history.replaceState(null, "", originalHref);
		}
	});
});
