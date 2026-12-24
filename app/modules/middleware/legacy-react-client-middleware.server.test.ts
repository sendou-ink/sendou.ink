import { describe, expect, test } from "vitest";
import { flashToastFromCookies } from "~/utils/server-toast";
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
			why: "link click, from the page being left",
			url: "/builds.data?_routes=x",
			referer: "https://sendou.ink/faq",
			expected: "/builds",
		},
		{
			why: "submission to another page",
			url: "/friends.data",
			method: "POST",
			referer: "https://sendou.ink/u/sendou",
			expected: "/u/sendou",
		},
		{
			why: "foreign referer",
			url: "/u/sendou.data",
			referer: "https://example.com/",
			expected: "/u/sendou",
		},
	])("$why", ({ url, method, referer, expected }) => {
		const request = new Request(new URL(url, "https://sendou.ink"), {
			method,
			headers: referer ? { Referer: referer } : {},
		});

		expect(legacyReloadTarget(request)).toBe(expected);
	});
});

describe("legacyReactClientMiddleware", () => {
	const run = (path: string, init?: RequestInit) =>
		legacyReactClientMiddleware(
			{ request: new Request(`https://sendou.ink${path}`, init) } as Parameters<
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

	test.each([
		{ method: "POST", toast: "sendou.ink was just updated. Please try again" },
		{ method: "GET", toast: undefined },
	])(
		"tells of a lost submission after the reload ($method)",
		async ({ method, toast }) => {
			const response = await run("/lfg/new.data", { method });

			expect(
				flashToastFromCookies(response.headers.get("Set-Cookie") ?? "")
					?.message,
			).toBe(toast);
		},
	);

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
