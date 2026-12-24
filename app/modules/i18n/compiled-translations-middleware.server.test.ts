import type { StartMiddleware } from "@solidjs/vite-plugin";
import { describe, expect, test, vi } from "vitest";
import { compiledTranslationsMiddleware } from "./compiled-translations-middleware.server";

vi.mock("virtual:i18n-build", () => ({
	buildInfo: {
		compiled: true,
		localizedChunks: [],
		gameModuleUrls: { en: {} },
		dateFnsLocaleUrls: {},
	},
}));

const STYLESHEET = '<link rel="stylesheet" href="/assets/page.css">';
const SCRIPT = '<link rel="modulepreload" href="/assets/startup.js">';

async function headOf(html: string) {
	const response = (await compiledTranslationsMiddleware(
		{ locals: {} } as Parameters<StartMiddleware>[0],
		async () =>
			new Response(html, { headers: { "Content-Type": "text/html" } }),
	)) as Response;

	return response.text();
}

describe("compiledTranslationsMiddleware", () => {
	test.each([
		{ why: "a page with scripts", scripts: SCRIPT },
		{ why: "a page without scripts", scripts: "" },
	])(
		"preloads the font after the stylesheets and before the scripts on $why",
		async ({ scripts }) => {
			const html = await headOf(
				`<html lang="en"><head>${STYLESHEET}${scripts}</head><body></body></html>`,
			);

			expect(html).toMatch(
				new RegExp(
					`${STYLESHEET}<link rel="preload" [^>]*as="font"[^>]*>${scripts}</head>`,
				),
			);
		},
	);
});
