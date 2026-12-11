import { useNavigate } from "@solidjs/router";
import { createSignal, onSettled, type ParentComponent } from "solid-js";
import * as v from "valibot";
import { describe, expect, test } from "vitest";
import { useSearchParam } from "~/modules/search-params/hooks";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { renderRoutes } from "~/utils/test-render.solid";
import { RenderErrorBoundary, useLoaderData } from "./matches.solid";
import { type LazyRouteModule, page } from "./route-table.solid";

let routeCount = 0;

describe("useLoaderData", () => {
	test("a route being navigated away from keeps its data until it unmounts", async () => {
		const suffix = ++routeCount;
		const seenStartsAt: unknown[] = [];
		let navigate!: (to: string) => void;

		function Leaving() {
			const data = useLoaderData<{ lobby: { startsAt: number } }>();
			navigate = useNavigate();
			// a clock ticking while the navigation waits for the next page's data
			const [now, setNow] = createSignal(0);
			onSettled(() => {
				const interval = setInterval(() => setNow((value) => value + 1), 5);
				return () => clearInterval(interval);
			});
			const startsAt = () => {
				now();
				seenStartsAt.push(data.lobby.startsAt);
				return data.lobby.startsAt;
			};

			return <div data-testid="leaving">{startsAt()}</div>;
		}

		const screen = await renderRoutes([
			page({
				id: `leaving-${suffix}`,
				path: "/",
				pattern: "/",
				module: routeModule(Leaving),
				component: Leaving,
				remote: { load: async () => ({ lobby: { startsAt: 1 } }) },
			}),
			page({
				id: `entered-${suffix}`,
				path: "/other",
				pattern: "/other",
				module: routeModule(Entered),
				component: Entered,
				remote: {
					load: async () => {
						await new Promise((resolve) => setTimeout(resolve, 200));
						return {};
					},
				},
			}),
		]);
		await expect.element(screen.getByTestId("leaving")).toHaveTextContent("1");

		navigate("/other");
		await expect.element(screen.getByTestId("entered")).toBeVisible();

		expect(seenStartsAt.every((value) => value === 1)).toBe(true);
	});
});

describe("loader revalidation", () => {
	test("writing only params no loader reads refetches no loader", async () => {
		const suffix = ++routeCount;
		const definition = SearchParams.define({
			view: SP.param(v.picklist(["list", "grid"]), {
				default: "list",
				loader: false,
			}),
		});
		let loaderCalls = 0;
		let setView!: (view: "list" | "grid") => void;

		function Page() {
			const [view, set] = useSearchParam(definition, "view");
			setView = set;

			return <div data-testid="view">{view()}</div>;
		}

		const screen = await renderRoutes([
			page({
				id: `client-only-search-${suffix}`,
				path: "/",
				pattern: "/",
				module: routeModule(Page),
				component: Page,
				remote: {
					load: async () => {
						loaderCalls++;
						return {};
					},
				},
			}),
		]);
		await expect.element(screen.getByTestId("view")).toHaveTextContent("list");

		setView("grid");
		await expect.element(screen.getByTestId("view")).toHaveTextContent("grid");

		expect(loaderCalls).toBe(1);
	});
});

describe("RenderErrorBoundary", () => {
	test("shows what a child throws while rendering in the route's error boundary", async () => {
		function Throwing(): never {
			throw new Error("render failed");
		}

		const screen = await renderRoutes([
			{
				path: "/",
				component: () => (
					<RenderErrorBoundary
						component={(props) => (
							<p data-testid="boundary">{(props.error as Error).message}</p>
						)}
					>
						<Throwing />
					</RenderErrorBoundary>
				),
			},
		]);

		await expect
			.element(screen.getByTestId("boundary"))
			.toHaveTextContent("render failed");
	});
});

function Entered() {
	return <div data-testid="entered">entered</div>;
}

function routeModule(component: ParentComponent): LazyRouteModule {
	const module = { default: component };

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}
