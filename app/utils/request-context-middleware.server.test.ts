import { describe, expect, test } from "vitest";
import { createRouterContextProvider } from "./http";
import { invariant } from "./invariant";
import { errorToast } from "./remix.server";
import { submitterPageContextMiddleware } from "./request-context-middleware.server";

const ROUTE_URL = "http://localhost:5173/to/1/stream-queue";

const middleware = submitterPageContextMiddleware(
	(params) => `/to/${params.id}/admin/stream`,
);

const toastLocationOf = async (request: Request) => {
	const response = await middleware(
		{
			request,
			url: new URL(request.url),
			params: { id: "1" },
			pattern: "/to/:id/stream-queue",
			context: createRouterContextProvider(),
		},
		async () => {
			try {
				errorToast("Nope");
			} catch (thrown) {
				return thrown as Response;
			}
		},
	);

	invariant(response, "middleware returned no response");

	return response.headers.get("Location");
};

const submission = (referer?: string) =>
	new Request(ROUTE_URL, {
		method: "POST",
		headers: referer ? { Referer: referer } : {},
	});

describe("submitterPageContextMiddleware", () => {
	test.each([
		{
			why: "the page submitted from",
			referer: "http://localhost:5173/to/1/broadcast/twitch/test?tab=scenes",
			expected: "/to/1/broadcast/twitch/test?tab=scenes&__error=Nope",
		},
		{
			why: "the fallback without a referer",
			referer: undefined,
			expected: "/to/1/admin/stream?__error=Nope",
		},
		{
			why: "the fallback for a referer of another site",
			referer: "https://example.com/to/1/matches/2",
			expected: "/to/1/admin/stream?__error=Nope",
		},
		{
			why: "the fallback for a referer path leading off the site",
			referer: "http://localhost:5173//example.com",
			expected: "/to/1/admin/stream?__error=Nope",
		},
	])("sends a submission's toast to $why", async ({ referer, expected }) => {
		expect(await toastLocationOf(submission(referer))).toBe(expected);
	});

	test("leaves the toasts of a load on the route itself", async () => {
		const location = await toastLocationOf(
			new Request(ROUTE_URL, {
				headers: { Referer: "http://localhost:5173/to/1/brackets" },
			}),
		);

		expect(location).toBe("?__error=Nope");
	});
});
