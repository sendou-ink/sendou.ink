import { describe, expect, test } from "vitest";
import { renderRoutes } from "~/utils/test-render";
import { RenderErrorBoundary, useMatches } from "./matches";
import { type LazyRouteModule, page } from "./page";

describe("useMatches", () => {
	test("gives each matched route the params of its own pattern", async () => {
		function MatchedParams() {
			const matches = useMatches();

			return (
				<p data-testid="params">
					{matches()
						.map((match) => JSON.stringify(match.params))
						.join(" ")}
				</p>
			);
		}

		const screen = await renderRoutes(
			[
				page({
					id: "tournament",
					path: "/to/:id",
					pattern: "/to/:id",
					module: routeModule(),
					component: (props) => props.children,
					children: [
						page({
							id: "match",
							path: "/matches/:mid",
							pattern: "/to/:id/matches/:mid",
							module: routeModule(),
							component: MatchedParams,
						}),
					],
				}),
			],
			{ path: "/to/5/matches/7" },
		);

		await expect
			.element(screen.getByTestId("params"))
			.toHaveTextContent('{} {"id":"5"} {"id":"5","mid":"7"}');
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

function routeModule(): LazyRouteModule {
	const module = { default: () => null };

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}
