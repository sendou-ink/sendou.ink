import type { ParentComponent } from "solid-js";
import { describe, expect, test } from "vitest";
import { renderRoutes } from "~/utils/test-render.solid";
import { type ClientAction, data } from "./client-action.solid";
import { type Fetcher, pendingFetchers, useFetcher } from "./fetcher.solid";
import { useLoaderData } from "./matches.solid";
import { type LazyRouteModule, page } from "./route-table.solid";
import { isRouteErrorResponse, type RemoteActionInput } from "./types";

let routeCount = 0;

describe("clientAction", () => {
	test("runs in place of the action, its result being the fetcher's data and the loaders revalidating after it", async () => {
		const { screen, fetcher, calls } = await renderPage({
			act: async () => ({ ok: true }),
			clientAction: async ({ serverAction }) => ({
				fromServer: await serverAction(),
			}),
		});

		await fetcher().submit({ _action: "TEST" });

		await expect.element(screen.getByTestId("page")).toHaveTextContent("2");
		expect(fetcher().data()).toEqual({ fromServer: { ok: true } });
		expect(calls.actions).toBe(1);
		expect(pendingFetchers()).toBe(0);
	});

	test("skips the revalidation when it returns data with an error status", async () => {
		const { screen, fetcher, calls } = await renderPage({
			act: async () => {
				throw new TypeError("Failed to fetch");
			},
			clientAction: async ({ serverAction }) => {
				try {
					return await serverAction();
				} catch {
					return data(null, { status: 503 });
				}
			},
		});

		await fetcher().submit({ _action: "TEST" });

		expect(fetcher().data()).toBeNull();
		expect(fetcher().state()).toBe("idle");
		expect(calls.loads).toBe(1);
		await expect.element(screen.getByTestId("page")).toHaveTextContent("1");
	});

	test("its serverAction throws the action's error status, which shows in the route's error boundary when thrown on", async () => {
		const { screen, fetcher } = await renderPage({
			act: async () => ({
				__routeError: { status: 404, statusText: "Not Found", data: null },
			}),
			clientAction: async ({ serverAction }) => serverAction(),
		});

		await fetcher().submit({ _action: "TEST" });

		await expect
			.element(screen.getByTestId("boundary"))
			.toHaveTextContent("status 404");
	});

	test("what it throws shows in the route's error boundary", async () => {
		const { screen, fetcher, calls } = await renderPage({
			act: async () => ({ ok: true }),
			clientAction: async () => {
				throw new Error("client action failed");
			},
		});

		await fetcher().submit({ _action: "TEST" });

		await expect
			.element(screen.getByTestId("boundary"))
			.toHaveTextContent("client action failed");
		expect(calls.actions).toBe(0);
	});
});

async function renderPage(options: {
	act: (input: RemoteActionInput) => Promise<unknown>;
	clientAction: ClientAction;
}) {
	const suffix = ++routeCount;
	const calls = { loads: 0, actions: 0 };
	let fetcher!: Fetcher<unknown>;

	function Page() {
		const loaderData = useLoaderData<{ count: number }>();
		fetcher = useFetcher();

		return <div data-testid="page">{loaderData.count}</div>;
	}

	const screen = await renderRoutes([
		page({
			id: `client-action-${suffix}`,
			path: "/",
			pattern: "/",
			module: routeModule(Page, {
				clientAction: options.clientAction,
				ErrorBoundary: Boundary,
			}),
			component: Page,
			errorBoundary: true,
			remote: {
				load: async () => ({ count: ++calls.loads }),
				act: (input) => {
					calls.actions++;
					return options.act(input);
				},
			},
		}),
	]);
	await expect.element(screen.getByTestId("page")).toHaveTextContent("1");

	return { screen, fetcher: () => fetcher, calls };
}

function Boundary(props: { error: unknown }) {
	return (
		<p data-testid="boundary">
			{isRouteErrorResponse(props.error)
				? `status ${props.error.status}`
				: (props.error as Error).message}
		</p>
	);
}

function routeModule(
	component: ParentComponent,
	exports: Pick<
		NonNullable<ReturnType<LazyRouteModule["peek"]>>,
		"clientAction" | "ErrorBoundary"
	>,
): LazyRouteModule {
	const module = { default: component, ...exports };

	return Object.assign(async () => module, {
		preload: async () => module,
		peek: () => module,
	});
}
