import { describe, expect, test } from "vitest";
import { DEFAULT_MAX_BODY_BYTES } from "~/form/parse.server";
import { responseOf } from "~/modules/resource-routes/resource-route-handler.server";
import { POST } from "./api.voice.webhook";

describe("voice webhook", () => {
	test("accepts Daily's check of a new endpoint", async () => {
		const response = await post(JSON.stringify({ test: "test" }));

		expect(response.status).toBe(200);
	});

	test("refuses an oversized body sent without its length", async () => {
		const response = await post(
			new Blob(["a".repeat(DEFAULT_MAX_BODY_BYTES + 1)]).stream(),
		);

		expect(response.status).toBe(413);
	});
});

function post(body: string | ReadableStream) {
	const request = new Request("http://app.com/api/voice/webhook", {
		method: "POST",
		body,
		duplex: "half",
	} as RequestInit);

	return responseOf(POST, { request, params: {}, url: new URL(request.url) });
}
