import { describe, expect, test } from "vitest";
import {
	legacyReactClientMiddleware,
	legacyReloadTarget,
} from "./legacy-react-client-middleware.server";

describe("legacyReloadTarget", () => {
	test.each([
		{ why: "root", url: "/_.data", referer: null, expected: "/" },
		{
			why: "page",
			url: "/to/1/brackets.data?_routes=a,b",
			referer: null,
			expected: "/to/1/brackets",
		},
		{
			why: "trailing slash",
			url: "/builds/_.data?page=2",
			referer: null,
			expected: "/builds/?page=2",
		},
		{
			why: "same origin referer",
			url: "/api/thing.data",
			referer: "https://sendou.ink/q/looking?x=1",
			expected: "/q/looking?x=1",
		},
		{
			why: "foreign referer",
			url: "/u/sendou.data",
			referer: "https://example.com/",
			expected: "/u/sendou",
		},
	])("$why", ({ url, referer, expected }) => {
		expect(
			legacyReloadTarget(new URL(url, "https://sendou.ink"), referer),
		).toBe(expected);
	});
});

describe("legacyReactClientMiddleware", () => {
	const run = (path: string) =>
		legacyReactClientMiddleware(
			{ request: new Request(`https://sendou.ink${path}`) } as Parameters<
				typeof legacyReactClientMiddleware
			>[0],
			async () => new Response("page"),
		);

	test("asks a React Router client to reload the document for a data request", async () => {
		const response = await run("/u/sendou.data");

		expect(response.status).toBe(204);
		expect(response.headers.get("X-Remix-Redirect")).toBe("/u/sendou");
		expect(response.headers.get("X-Remix-Reload-Document")).toBe("true");
	});

	test("asks a React Router client to reload the document for a manifest request", async () => {
		const response = await run("/__manifest?paths=/a&version=x");

		expect(response.status).toBe(204);
		expect(response.headers.get("X-Remix-Reload-Document")).toBe("true");
	});

	test("passes other requests on", async () => {
		const response = await run("/u/sendou");

		expect(await response.text()).toBe("page");
	});
});
