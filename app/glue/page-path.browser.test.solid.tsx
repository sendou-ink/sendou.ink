import { useNavigate } from "@solidjs/router";
import {
	configureServerFunctionsClient,
	createServerReference,
} from "@solidjs/web/server-functions";
import type { ParentComponent, ParentProps } from "solid-js";
import { beforeEach, describe, expect, test } from "vitest";
import { renderRoutes } from "~/utils/test-render.solid";
import { useLoaderData } from "./matches.solid";
import { sendPagePathWithServerFunctionCalls } from "./page-path.solid";
import { PAGE_PATH_HEADER } from "./page-path-header";
import { type LazyRouteModule, page } from "./route-table.solid";
import type { RemoteLoaderInput } from "./types";

let routeCount = 0;
/** The server function calls made: function id and the page path they were sent for. */
let calls: Array<{ id: string; pagePath: string }> = [];
let redirectResponses: Response[] = [];

describe("sendPagePathWithServerFunctionCalls", () => {
	beforeEach(() => {
		calls = [];
		redirectResponses = [];
		sendPagePathWithServerFunctionCalls();
		configureServerFunctionsClient({ fetch: fakeServer });
	});

	test("a layout loader redirecting its page to a child page is read again for the child page", async () => {
		const { navigate, screen, layoutId, resultsId } = await renderUserPage();

		navigate("/u/1");

		await expect
			.element(screen.getByTestId("results"))
			.toHaveTextContent("Wanda results");
		expect(calls).toHaveLength(3);
		expect(calls).toEqual(
			expect.arrayContaining([
				{ id: layoutId, pagePath: "/u/1" },
				{ id: resultsId, pagePath: "/u/1/results" },
				{ id: layoutId, pagePath: "/u/1/results" },
			]),
		);
	});

	test("reads the body of a redirected loader response so the request completes", async () => {
		const { navigate, screen } = await renderUserPage();

		navigate("/u/1");

		await expect
			.element(screen.getByTestId("results"))
			.toHaveTextContent("Wanda results");
		expect(redirectResponses).toHaveLength(1);
		await expect
			.poll(() => redirectResponses.every((response) => response.bodyUsed))
			.toBe(true);
	});

	test("navigating between a layout's child pages reads only the child page's loader", async () => {
		const { navigate, screen, buildsId } = await renderUserPage();
		navigate("/u/1/results");
		await expect
			.element(screen.getByTestId("results"))
			.toHaveTextContent("Wanda results");
		calls = [];

		navigate("/u/1/builds");

		await expect
			.element(screen.getByTestId("builds"))
			.toHaveTextContent("Wanda builds");
		expect(calls).toEqual([{ id: buildsId, pagePath: "/u/1/builds" }]);
	});
});

/** Answers loader reads as a layout sending its page without a child page to the results page does. */
async function fakeServer(input: RequestInfo | URL, init?: RequestInit) {
	const url = new URL(String(input), window.location.href);
	const id = decodeURIComponent(url.pathname.split("/").at(-1)!);
	const pagePath = decodeURIComponent(
		new Headers(init?.headers).get(PAGE_PATH_HEADER) ?? "",
	);
	calls.push({ id, pagePath });

	const [loaderInput] = JSON.parse(
		decodeURIComponent(url.search.replace(/^\?args=/, "")),
	) as [RemoteLoaderInput];
	if (id.startsWith("layout") && pagePath === loaderInput.pathname) {
		const response = new Response("null", {
			headers: {
				"X-Server-Function-Redirect": `302 ${window.location.origin}${pagePath}/results`,
			},
		});
		redirectResponses.push(response);

		return response;
	}

	return Response.json(
		{ name: "Wanda" },
		{ headers: { "X-Server-Function-Format": "8" } },
	);
}

async function renderUserPage() {
	const suffix = ++routeCount;
	const layoutId = `layout-${suffix}`;
	const resultsId = `results-${suffix}`;
	const buildsId = `builds-${suffix}`;
	let navigate!: (to: string) => void;

	function Front() {
		navigate = useNavigate();

		return <div data-testid="front" />;
	}

	function Layout(props: ParentProps) {
		const data = useLoaderData<{ name: string }>();

		return (
			<>
				<p data-testid="layout">{data.name}</p>
				{props.children}
			</>
		);
	}

	function Index() {
		return <p data-testid="index" />;
	}

	const childPage = (name: string, functionId: string) => {
		function Child() {
			const data = useLoaderData<{ name: string }>();

			return (
				<p data-testid={name}>
					{data.name} {name}
				</p>
			);
		}

		return page({
			id: functionId,
			path: `/${name}`,
			pattern: `/u/:identifier/${name}`,
			module: routeModule(Child),
			component: Child,
			remote: { load: serverReference(functionId) },
		});
	};

	const screen = await renderRoutes([
		page({
			id: `front-${suffix}`,
			path: "/",
			pattern: "/",
			module: routeModule(Front),
			component: Front,
		}),
		page({
			id: layoutId,
			path: "/u/:identifier",
			pattern: "/u/:identifier",
			module: routeModule(Layout),
			component: Layout,
			remote: { load: serverReference(layoutId) },
			search: "none",
			children: [
				page({
					id: `index-${suffix}`,
					path: "/",
					pattern: "/u/:identifier",
					module: routeModule(Index),
					component: Index,
					index: true,
				}),
				childPage("results", resultsId),
				childPage("builds", buildsId),
			],
		}),
	]);
	await expect.element(screen.getByTestId("front")).toBeInTheDocument();

	return { navigate, screen, layoutId, resultsId, buildsId };
}

function serverReference(id: string) {
	return createServerReference(id, "load") as unknown as (
		input: RemoteLoaderInput,
	) => Promise<unknown>;
}

function routeModule(component: ParentComponent): LazyRouteModule {
	const module = { default: component };

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}
