import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { describe, expect, test } from "vitest";
import { forwardedProtoMiddleware } from "./forwarded-proto-middleware.server";

const requestSeenBehind = async (headers: Record<string, string>) => {
	const event = {
		request: new Request("http://sendou.ink/_server/x?a=1", {
			method: "POST",
			body: "typed",
			headers,
		}),
	} as StartRequestEvent;
	await forwardedProtoMiddleware(event, async () => new Response());

	return event.request;
};

describe("forwardedProtoMiddleware", () => {
	test.each([
		{ why: "https proxy", proto: "https", scheme: "https" },
		{ why: "a chain of proxies", proto: "https, http", scheme: "https" },
		{ why: "http proxy", proto: "http", scheme: "http" },
	])("puts the browser's scheme on the request: $why", async (row) => {
		const request = await requestSeenBehind({ "X-Forwarded-Proto": row.proto });

		expect(request.url).toBe(`${row.scheme}://sendou.ink/_server/x?a=1`);
	});

	test("leaves a request without the header alone", async () => {
		const request = await requestSeenBehind({});

		expect(request.url).toBe("http://sendou.ink/_server/x?a=1");
	});

	test("keeps the method and body", async () => {
		const request = await requestSeenBehind({ "X-Forwarded-Proto": "https" });

		expect(request.method).toBe("POST");
		expect(await new Response(request.body).text()).toBe("typed");
	});
});
