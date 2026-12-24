import type { StartMiddleware } from "@solidjs/vite-plugin";
import { describe, expect, test, vi } from "vitest";
import { compiledTranslationsMiddleware } from "./compiled-translations-middleware.server";

vi.mock("virtual:i18n-build", () => ({
	buildInfo: { compiled: false, localizedChunks: [] },
}));

describe("compiledTranslationsMiddleware", () => {
	test("leaves the preloads of the page rendered for it out of a redirect", async () => {
		const redirect = new Response(null, {
			status: 302,
			headers: {
				Location: "/to/1/brackets",
				Link: "</assets/startup.js>; rel=modulepreload",
			},
		});

		const response = (await compiledTranslationsMiddleware(
			{} as Parameters<StartMiddleware>[0],
			async () => redirect,
		)) as Response;

		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toBe("/to/1/brackets");
		expect(response.headers.has("Link")).toBe(false);
	});
});
