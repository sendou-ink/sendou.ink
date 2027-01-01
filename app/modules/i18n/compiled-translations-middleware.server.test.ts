import type { StartMiddleware } from "@solidjs/vite-plugin";
import { describe, expect, test, vi } from "vitest";
import { compiledTranslationsMiddleware } from "./compiled-translations-middleware.server";

const gameModuleUrls = vi.hoisted(() => (language: string) => ({
	"game-badges": `/assets/i18n/game-badges-${language}.js`,
	"game-misc": `/assets/i18n/game-misc-${language}.js`,
	gear: `/assets/i18n/gear-${language}.js`,
	weapons: `/assets/i18n/weapons-${language}.js`,
}));

vi.mock("virtual:i18n-build", () => ({
	buildInfo: {
		compiled: true,
		localizedChunks: ["page.js"],
		gameModuleUrls: {
			en: gameModuleUrls("en"),
			ja: gameModuleUrls("ja"),
		},
		dateFnsLocaleUrls: {},
	},
}));

const STYLESHEET = '<link rel="stylesheet" href="/assets/page.css">';
const SCRIPT = '<link rel="modulepreload" href="/assets/startup.js">';

async function rewritten(...chunks: string[]) {
	const html = new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) {
				controller.enqueue(new TextEncoder().encode(chunk));
			}
			controller.close();
		},
	});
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
			const html = await rewritten(
				`<html lang="en"><head>${STYLESHEET}${scripts}</head><body></body></html>`,
			);

			expect(html).toMatch(
				new RegExp(
					`${STYLESHEET}<link rel="preload" [^>]*as="font"[^>]*><script type="importmap">[^<]*</script>${scripts}</head>`,
				),
			);
		},
	);

	test.each([
		{ gameLanguage: "ja", why: "its own names", expected: "ja" },
		{ gameLanguage: "xx", why: "the default ones", expected: "en" },
	])(
		"maps the imports of in-game names for $gameLanguage to $why",
		async ({ gameLanguage, expected }) => {
			const html = await rewritten(
				`<html lang="en" data-game-language="${gameLanguage}"><head><script type="module" src="/assets/entry.js" async></script></head><body></body></html>`,
			);

			const [beforeEntry] = html.split('<script type="module"');
			const importMap = beforeEntry.match(
				/<script type="importmap">(.*?)<\/script>/,
			)?.[1];
			expect(JSON.parse(importMap!)).toEqual({
				imports: {
					"i18n-game/game-badges": `/assets/i18n/game-badges-${expected}.js`,
					"i18n-game/game-misc": `/assets/i18n/game-misc-${expected}.js`,
					"i18n-game/gear": `/assets/i18n/gear-${expected}.js`,
					"i18n-game/weapons": `/assets/i18n/weapons-${expected}.js`,
				},
			});
		},
	);

	test.each([
		{ language: "ja", path: "/assets/ja/page.js" },
		{ language: "en", path: "/assets/page.js" },
	])(
		"names the $language copies of the page's scripts in the head and in the hydration data",
		async ({ language, path }) => {
			const html = await rewritten(
				`<html lang="${language}"><head><link rel="modulepreload" href="/assets/page.js"></head><body>`,
				'<script>_assets={"page":"/assets/pa',
				'ge.js"}</script></body></html>',
			);

			expect(html).toContain(`href="${path}"`);
			expect(html).toContain(`<script>_assets={"page":"${path}"}</script>`);
		},
	);
});
