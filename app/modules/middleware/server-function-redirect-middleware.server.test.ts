import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { describe, expect, test } from "vitest";
import { redirect } from "~/utils/http";
import { serverFunctionRedirectMiddleware } from "./server-function-redirect-middleware.server";

describe("serverFunctionRedirectMiddleware", () => {
	const run = async (path: string, thrown: unknown) =>
		serverFunctionRedirectMiddleware(
			{ request: new Request(`http://app.com${path}`) } as StartRequestEvent,
			async () => {
				throw thrown;
			},
		);

	test("answers a redirect of a server function call in the form the router follows", async () => {
		const response = await run(
			"/_server/data/x",
			redirect("/suspended", { headers: { "Set-Cookie": "a=1" } }),
		);

		expect(response.status).toBe(200);
		expect(response.headers.get("Location")).toBeNull();
		expect(response.headers.get("X-Server-Function-Redirect")).toBe(
			"302 http://app.com/suspended",
		);
		expect(response.headers.getSetCookie()).toEqual(["a=1"]);
	});

	test.each([
		{ why: "a page's redirect", path: "/faq", thrown: redirect("/suspended") },
		{
			why: "a response that is no redirect",
			path: "/_server/data/x",
			thrown: new Response(null, { status: 404 }),
		},
		{ why: "an error", path: "/_server/data/x", thrown: new Error("oops") },
	])("passes on $why", async ({ path, thrown }) => {
		await expect(run(path, thrown)).rejects.toBe(thrown);
	});
});
