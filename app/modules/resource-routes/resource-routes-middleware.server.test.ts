import type { StartMiddleware, StartRequestEvent } from "@solidjs/vite-plugin";
import { describe, expect, test, vi } from "vitest";
import { logger } from "~/utils/logger";
import type { HandlerArgs } from "./resource-route-handler.server";
import {
	matchResourceRoute,
	resourceRoutesMiddleware,
} from "./resource-routes-middleware.server";

const PAGE_BODY = "page";

const mocks = vi.hoisted(() => {
	const answerWithMethod = ({ request, params }: HandlerArgs) => ({
		handled: request.method,
		params,
	});
	const tagging =
		(tag: string): StartMiddleware =>
		async (event, next) => {
			if (event.request.method === "OPTIONS") {
				return new Response(null, { status: 204 });
			}
			const response = await next();
			response.headers.append("X-Tags", tag);

			return response;
		};

	const resourceRoute = (path: string, module: object) => ({
		path,
		page: false,
		$handlers: { src: path, import: async () => module },
	});

	return {
		manifest: [
			resourceRoute("/read/:id", { GET: answerWithMethod }),
			resourceRoute("/post", { POST: answerWithMethod }),
			resourceRoute("/put", { PUT: answerWithMethod }),
			resourceRoute("/wrapped", {
				GET: answerWithMethod,
				middleware: [tagging("outer"), tagging("inner")],
			}),
			resourceRoute("/failing", {
				GET: () => {
					throw new Error("handler failed");
				},
				middleware: [tagging("outer")],
			}),
		],
		page: (pattern: string) => ({ path: pattern, info: { page: { pattern } } }),
	};
});

vi.mock("virtual:file-routes", () => ({ default: mocks.manifest }));
vi.mock("~/modules/page-routes/file-routes", () => ({
	routes: [mocks.page("/read/edit"), mocks.page("/:slug")],
	resourcePatterns: mocks.manifest.map((route) => route.path),
}));

describe("resourceRoutesMiddleware", () => {
	test.each([
		{ method: "GET", path: "/read/1", status: 200 },
		{ method: "HEAD", path: "/read/1", status: 200 },
		{ method: "OPTIONS", path: "/read/1", status: 200 },
		{ method: "POST", path: "/read/1", status: 405 },
		{ method: "GET", path: "/post", status: 400 },
		{ method: "POST", path: "/post", status: 200 },
		{ method: "PATCH", path: "/post", status: 200 },
		{ method: "PUT", path: "/put", status: 200 },
		{ method: "POST", path: "/put", status: 405 },
		{ method: "OPTIONS", path: "/wrapped", status: 204 },
		{ method: "POST", path: "/wrapped", status: 405 },
	])(
		"answers $method $path with a $status",
		async ({ method, path, status }) => {
			expect((await fetchRoute(path, method)).status).toBe(status);
		},
	);

	test("calls the handler with the params of the path", async () => {
		const response = await fetchRoute("/read/a%20b");

		expect(await response.json()).toEqual({
			handled: "GET",
			params: { id: "a b" },
		});
	});

	test("runs the route's middleware around the handler, the first outermost", async () => {
		const response = await fetchRoute("/wrapped");

		expect(response.headers.get("X-Tags")).toBe("inner, outer");
	});

	test("answers a handler's error with a 500 through the route's middleware", async () => {
		const logged = vi.spyOn(logger, "error").mockImplementation(() => {});

		const response = await fetchRoute("/failing");

		expect(response.status).toBe(500);
		expect(response.headers.get("X-Tags")).toBe("outer");
		expect(await response.text()).toBe("Unexpected Server Error");
		expect(logged).toHaveBeenCalledWith(new Error("handler failed"));
		logged.mockRestore();
	});

	test("leaves other paths to the pages", async () => {
		expect(await (await fetchRoute("/read/edit")).text()).toBe(PAGE_BODY);
		expect(await (await fetchRoute("/unknown")).text()).toBe(PAGE_BODY);
	});
});

describe("matchResourceRoute", () => {
	test.each([
		{ why: "a resource route", path: "/read/1", pattern: "/read/:id" },
		{ why: "a trailing slash", path: "/read/1/", pattern: "/read/:id" },
		{
			why: "a resource route over a less specific page",
			path: "/post",
			pattern: "/post",
		},
		{ why: "a more specific page", path: "/read/edit", pattern: undefined },
		{ why: "a longer path", path: "/read/1/more", pattern: undefined },
	])("matches $why", ({ path, pattern }) => {
		expect(matchResourceRoute(path)?.pattern).toBe(pattern);
	});
});

async function fetchRoute(path: string, method = "GET") {
	return resourceRoutesMiddleware(
		{
			request: new Request(`http://app.com${path}`, { method }),
		} as StartRequestEvent,
		async () => new Response(PAGE_BODY),
	);
}
