import { query, useIsRouting, useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { createMemo } from "solid-js";
import { describe, expect, test } from "vitest";
import { renderRoutes } from "~/utils/test-render";
import { RenderErrorBoundary, useMatches } from "./matches";
import { type LazyRouteModule, page } from "./page";

const READ_MS = 100;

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

	test("reads a page's data once when a link leads to its error page", async () => {
		const pages = pagesSharingData({ failing: () => true });
		const screen = await renderRoutes(pages.routes);

		await screen.getByRole("link", { name: "To first" }).click();
		await expect
			.element(screen.getByTestId("boundary"))
			.toHaveTextContent("first failed");
		await settled();

		expect(pages.reads).toEqual(["first"]);
	});

	test("keeps the error page, as loading, until the page a link leads to has its data", async () => {
		let isFailing = true;
		const pages = pagesSharingData({ failing: () => isFailing });
		const screen = await renderRoutes(pages.routes);

		await screen.getByRole("link", { name: "To first" }).click();
		await expect.element(screen.getByTestId("boundary")).toBeInTheDocument();
		isFailing = false;
		await screen.getByRole("link", { name: "To second" }).click();

		await expect.element(screen.getByText("Loading")).toBeInTheDocument();
		await expect.element(screen.getByTestId("boundary")).toBeInTheDocument();
		await expect
			.element(screen.getByTestId("data"))
			.toHaveTextContent("data of first");
		await expect.element(screen.getByText("Loading")).not.toBeInTheDocument();
		expect(pages.reads).toEqual(["first", "first"]);
	});

	test("shows a page working again when gone back to after another error", async () => {
		let isFailing = true;
		const pages = pagesSharingData({ failing: () => isFailing });
		const screen = await renderRoutes(pages.routes);

		await screen.getByRole("link", { name: "To first" }).click();
		await expect
			.element(screen.getByTestId("boundary"))
			.toHaveTextContent("first failed");
		await screen.getByRole("link", { name: "To second" }).click();
		await expect
			.element(screen.getByTestId("boundary"))
			.toHaveTextContent("first failed");
		await settled();
		isFailing = false;
		await screen.getByRole("button", { name: "Back" }).click();

		await expect
			.element(screen.getByTestId("data"))
			.toHaveTextContent("data of first");
	});
});

function routeModule(): LazyRouteModule {
	const module = { default: () => null };

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}

let queryCount = 0;

/** Two pages whose shared parent reads the data, below an error boundary there from the start. */
function pagesSharingData({ failing }: { failing: () => boolean }) {
	const reads: string[] = [];
	const read = query(async (id: string) => {
		reads.push(id);
		await wait(READ_MS);
		if (failing()) throw new Error(`${id} failed`);

		return `data of ${id}`;
	}, `boundary-test-${queryCount++}`);

	function Shell(props: { children?: JSX.Element }) {
		const navigate = useNavigate();
		// read by the app's loading bar
		const isRouting = useIsRouting();

		return (
			<>
				<a href="/first">To first</a>
				<a href="/first/second">To second</a>
				<button type="button" onClick={() => navigate(-1)}>
					Back
				</button>
				{isRouting() ? <p>Loading</p> : null}
				<RenderErrorBoundary
					component={(boundary) => (
						<p data-testid="boundary">{(boundary.error as Error).message}</p>
					)}
				>
					{props.children}
				</RenderErrorBoundary>
			</>
		);
	}

	function Reading() {
		const data = createMemo(() => read("first"));

		return <p data-testid="data">{data()}</p>;
	}

	return {
		reads,
		routes: [
			{
				path: "/",
				component: Shell,
				children: [
					{ path: "/", component: () => <p>home</p> },
					{
						path: "/first",
						component: Reading,
						children: [
							{ path: "/", component: () => null },
							{ path: "/second", component: () => null },
						],
					},
				],
			},
		],
	};
}

const settled = () => wait(READ_MS * 3);

function wait(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
