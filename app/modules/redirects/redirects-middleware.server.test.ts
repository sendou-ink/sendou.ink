import { describe, expect, test } from "vitest";
import { redirectsMiddleware } from "./redirects-middleware.server";

describe("redirectsMiddleware", () => {
	test.each([
		{ why: "a page", path: "//faq?a=1", expected: "/faq?a=1" },
		{ why: "only slashes", path: "///", expected: "/" },
		{ why: "another site", path: "//evil.com/faq", expected: "/evil.com/faq" },
		{
			why: "another site after a backslash",
			path: "/\\evil.com",
			expected: "/evil.com",
		},
		{
			why: "another site after an encoded backslash",
			path: "//%5Cevil.com",
			expected: "/%5Cevil.com",
		},
	])(
		"a read of a path starting with many slashes goes to the one with one: $why",
		async ({ path, expected }) => {
			const response = await run(path);

			expect(response.status).toBe(302);
			expect(response.headers.get("Location")).toBe(expected);
		},
	);

	test("redirects a moved page", async () => {
		expect((await run("/play")).headers.get("Location")).toBe("/q");
	});

	test.each([
		{ why: "other pages", path: "/faq", method: "GET" },
		{ why: "a write to a path with many slashes", path: "//x", method: "POST" },
	])("passes on $why", async ({ path, method }) => {
		expect(await (await run(path, method)).text()).toBe("page");
	});
});

async function run(path: string, method = "GET") {
	const request = new Request(`https://sendou.ink${path}`, { method });

	try {
		return (await redirectsMiddleware(
			{ request, url: new URL(request.url) } as Parameters<
				typeof redirectsMiddleware
			>[0],
			async () => new Response("page"),
		)) as Response;
	} catch (error) {
		if (error instanceof Response) return error;
		throw error;
	}
}
