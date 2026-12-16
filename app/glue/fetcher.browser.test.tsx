import { useLocation } from "@solidjs/router";
import type { ParentComponent } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { renderRoutes } from "~/utils/test-render";
import { type Fetcher, pendingFetchers, useFetcher } from "./fetcher";
import { useLoaderData } from "./matches";
import { type LazyRouteModule, page } from "./route-table";

let routeCount = 0;

afterEach(() => {
	vi.restoreAllMocks();
});

describe("useFetcher", () => {
	test("returns to idle after a submission and the revalidation it starts", async () => {
		const suffix = ++routeCount;
		let loaderCalls = 0;
		let fetcher!: Fetcher<{ ok: boolean }>;

		function Page() {
			const data = useLoaderData<{ count: number }>();
			fetcher = useFetcher();

			return (
				<div data-testid="page" data-state={fetcher.state()}>
					{data.count}
				</div>
			);
		}

		const screen = await renderRoutes([
			page({
				id: `submitting-${suffix}`,
				path: "/",
				pattern: "/",
				module: routeModule(Page),
				component: Page,
				remote: {
					load: async () => ({ count: ++loaderCalls }),
					act: async () => ({ ok: true }),
				},
			}),
		]);
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");

		await fetcher.submit({ _action: "TEST" });

		await expect.element(screen.getByTestId("page")).toHaveTextContent("2");
		expect(fetcher.state()).toBe("idle");
		expect(fetcher.data()).toEqual({ ok: true });
		expect(pendingFetchers()).toBe(0);
		await expect
			.element(screen.getByTestId("page"))
			.toHaveAttribute("data-state", "idle");
	});

	test("returns to idle after a submission whose revalidation redirects", async () => {
		const suffix = ++routeCount;
		let submitted = false;
		let fetcher!: Fetcher<{ ok: boolean }>;

		function Page() {
			fetcher = useFetcher();

			return <div data-testid="page">page</div>;
		}

		const screen = await renderRoutes([
			page({
				id: `redirecting-${suffix}`,
				path: "/",
				pattern: "/",
				module: routeModule(Page),
				component: Page,
				remote: {
					load: async () =>
						submitted
							? new Response(null, {
									status: 302,
									headers: { Location: "/other" },
								})
							: {},
					act: async () => {
						submitted = true;
						return { ok: true };
					},
				},
			}),
			page({
				id: `redirect-target-${suffix}`,
				path: "/other",
				pattern: "/other",
				module: routeModule(Other),
				component: Other,
				remote: { load: async () => ({}) },
			}),
		]);
		await expect.element(screen.getByTestId("page")).toBeVisible();

		await fetcher.submit({ _action: "TEST" });

		await expect.element(screen.getByTestId("other")).toBeVisible();
		expect(pendingFetchers()).toBe(0);
	});

	test.each([
		{
			why: "the connection dropped",
			act: async () => {
				throw new TypeError("Failed to fetch");
			},
		},
		{
			why: "a proxy answered for the app",
			act: async () => {
				throw Object.assign(
					new Error("Server function call failed with status 502"),
					{ status: 502 },
				);
			},
		},
	])(
		"asks for an error toast and reloads nothing when $why",
		async ({ act }) => {
			vi.spyOn(console, "warn").mockImplementation(() => {});
			const suffix = ++routeCount;
			let loaderCalls = 0;
			let fetcher!: Fetcher<unknown>;

			function Page() {
				const data = useLoaderData<{ count: number }>();
				const location = useLocation();
				fetcher = useFetcher();

				return (
					<div data-testid="page" data-search={location.search}>
						{data.count}
					</div>
				);
			}

			const screen = await renderRoutes(
				[
					page({
						id: `unreachable-${suffix}`,
						path: "/",
						pattern: "/",
						module: routeModule(Page),
						component: Page,
						remote: { load: async () => ({ count: ++loaderCalls }), act },
					}),
				],
				{ path: "/?tab=info&__success=Saved" },
			);
			await expect.element(screen.getByTestId("page")).toHaveTextContent("1");

			await fetcher.submit({ _action: "TEST" });

			await expect
				.poll(() =>
					shownSearchParams(screen.getByTestId("page")).get("__error"),
				)
				.toMatch(/^Couldn't reach/);
			expect(shownSearchParams(screen.getByTestId("page")).get("tab")).toBe(
				"info",
			);
			expect(
				shownSearchParams(screen.getByTestId("page")).has("__success"),
			).toBe(false);
			expect(fetcher.state()).toBe("idle");
			expect(fetcher.data()).toBeUndefined();
			await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
			expect(pendingFetchers()).toBe(0);
		},
	);

	test("returns to idle after a load", async () => {
		const suffix = ++routeCount;
		vi.spyOn(window, "fetch").mockResolvedValue(
			new Response(JSON.stringify({ loaded: true })),
		);
		let fetcher!: Fetcher<{ loaded: boolean }>;

		function Page() {
			fetcher = useFetcher();

			return (
				<div data-testid="page" data-state={fetcher.state()}>
					{fetcher.data()?.loaded ? "loaded" : "empty"}
				</div>
			);
		}

		const screen = await renderRoutes([
			page({
				id: `loading-${suffix}`,
				path: "/",
				pattern: "/",
				module: routeModule(Page),
				component: Page,
			}),
		]);
		await expect.element(screen.getByTestId("page")).toHaveTextContent("empty");

		await fetcher.load("/api/zz-fetcher-test");

		await expect
			.element(screen.getByTestId("page"))
			.toHaveTextContent("loaded");
		expect(fetcher.state()).toBe("idle");
		expect(pendingFetchers()).toBe(0);
	});
});

function shownSearchParams(locator: { element: () => Element }) {
	return new URLSearchParams(
		locator.element().getAttribute("data-search") ?? undefined,
	);
}

function Other() {
	return <div data-testid="other">other</div>;
}

function routeModule(component: ParentComponent): LazyRouteModule {
	const module = { default: component };

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}
