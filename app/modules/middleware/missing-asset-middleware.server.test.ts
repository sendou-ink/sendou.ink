import type { StartRequestEvent } from "@solidjs/vite-plugin";
import { describe, expect, test } from "vitest";
import { missingAssetMiddleware } from "./missing-asset-middleware.server";

describe("missingAssetMiddleware", () => {
	test.each([
		{ why: "a missing asset", path: "/assets/old-build.js", status: 404 },
		{ why: "a page", path: "/builds", status: 200 },
	])("answers $why with $status", async ({ path, status }) => {
		const response = await missingAssetMiddleware(
			{
				request: new Request(`https://sendou.ink${path}`),
			} as StartRequestEvent,
			async () => new Response("page"),
		);

		expect(response.status).toBe(status);
	});
});
