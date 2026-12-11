import type { ParentComponent } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { renderRoutes } from "~/utils/test-render.solid";
import { type Fetcher, pendingFetchers, useFetcher } from "./fetcher.solid";
import { useLoaderData } from "./matches.solid";
import { type LazyRouteModule, page } from "./route-table.solid";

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
