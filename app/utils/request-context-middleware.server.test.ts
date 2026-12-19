import { describe, expect, test } from "vitest";
import { createRouterContextProvider } from "./http";
import { invariant } from "./invariant";
import { errorToast } from "./remix.server";
import { requestContextMiddleware } from "./request-context-middleware.server";

const MUTATION_URL = "http://localhost:5173/_server/abc123";

const toastLocationOf = async (request: Request) => {
	const response = await requestContextMiddleware(
		{
			request,
			url: new URL(request.url),
			params: {},
			pattern: "/_server/*",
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

const mutationCall = (referer?: string) =>
	new Request(MUTATION_URL, {
		method: "POST",
		headers: referer ? { Referer: referer } : {},
	});

describe("requestContextMiddleware", () => {
	test.each([
		{
			why: "the page it was called from",
			referer: "http://localhost:5173/to/1/broadcast/twitch/test?tab=scenes",
			expected: "/to/1/broadcast/twitch/test?tab=scenes&__error=Nope",
		},
		{
			why: "the call itself without a referer",
			referer: undefined,
			expected: "/_server/abc123?__error=Nope",
		},
		{
			why: "the call itself for a referer of another site",
			referer: "https://example.com/to/1/matches/2",
			expected: "/_server/abc123?__error=Nope",
		},
		{
			why: "the call itself for a referer path leading off the site",
			referer: "http://localhost:5173//example.com",
			expected: "/_server/abc123?__error=Nope",
		},
	])("sends a mutation call's toast to $why", async ({ referer, expected }) => {
		expect(await toastLocationOf(mutationCall(referer))).toBe(expected);
	});

	test("leaves the toasts of a page request on the page itself", async () => {
		const location = await toastLocationOf(
			new Request("http://localhost:5173/to/1/brackets", {
				headers: { Referer: "http://localhost:5173/to/1/matches/2" },
			}),
		);

		expect(location).toBe("/to/1/brackets?__error=Nope");
	});
});
