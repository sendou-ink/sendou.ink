import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { pageRouteMiddleware } from "./page-middleware.server";

const mocks = vi.hoisted(() => {
	const calls: string[] = [];
	const page = (path: string, middleware?: string, children?: object[]) => ({
		path,
		page: true,
		children,
		$middleware: middleware
			? {
					import: async () => ({
						middleware: [
							(
								_event: unknown,
								next: () => Promise<Response>,
								{ params }: { params: Record<string, string> },
							) => {
								calls.push(`${middleware} ${JSON.stringify(params)}`);

								return next();
							},
						],
					}),
				}
			: undefined,
	});

	return {
		calls,
		pageRoutes: [
			page("/u/:id", "layout", [page("/", "index"), page("/builds")]),
			page("/faq"),
		],
		routes: ["/u/:id", "/u/:id/builds", "/faq"].map((pattern) => ({
			info: { page: { pattern } },
		})),
	};
});

vi.mock("virtual:file-routes", () => ({ pageRoutes: mocks.pageRoutes }));
vi.mock("./file-routes", () => ({ routes: mocks.routes }));

describe("pageRouteMiddleware", () => {
	beforeEach(() => {
		mocks.calls.length = 0;
	});

	test.each([
		{
			why: "a layout's before its index page's",
			path: "/u/1",
			calls: ['layout {"id":"1"}', 'index {"id":"1"}'],
		},
		{
			why: "a layout's for a page below it with none of its own",
			path: "/u/1/builds",
			calls: ['layout {"id":"1"}'],
		},
		{ why: "none for a page without any", path: "/faq", calls: [] },
		{ why: "none for an unknown path", path: "/unknown", calls: [] },
	])("runs $why", async ({ path, calls }) => {
		const response = await pageRouteMiddleware(
			{
				request: new Request(`http://app.com${path}`),
				locals: {},
			} as StartRequestEvent,
			async () => new Response("page"),
		);

		expect(await (response as Response).text()).toBe("page");
		expect(mocks.calls).toEqual(calls);
	});
});
