/**
 * Points a rendered page at the client compiled for its language
 * (`vite-i18n-plugin.ts`): the default language's chunks live in `assets/`, every other language's copies of
 * the translated chunks in `assets/<language>/`. An import map points the client's imports of in-game names at the
 * ones of the game language. The ones the page's routes use and the language's date-fns locale are preloaded so the
 * client doesn't wait for them before hydrating. In development the page carries its languages' catalog instead.
 * The font is preloaded here too, as only here its place in the finished head can be picked.
 */

import { buildInfo } from "virtual:i18n-build";
import type { StartMiddleware } from "@solidjs/vite-plugin";
import lexendLatinUrl from "~/styles/fonts/lexend-latin.woff2?url";
import * as Catalogs from "./catalog";
import {
	DEFAULT_LANGUAGE,
	GAME_NAMESPACES,
	type GameLanguageCode,
	type GameNamespace,
	gameNamesSpecifier,
	isGameNamespace,
	languageChain,
} from "./config";
import { resources } from "./resources.server";

/** The date-fns locale `loadDateFnsLocale()` imports for a site language before hydrating (see `~/utils/dates`). */
const DATE_FNS_LOCALES: Partial<Record<string, string>> = {
	de: "de",
	"es-ES": "es",
	"es-US": "es",
	"fr-EU": "fr",
	ja: "ja",
	zh: "zh-CN",
};

const FONT_PRELOAD = `<link rel="preload" href="${lexendLatinUrl}" as="font" type="font/woff2" crossorigin="anonymous">`;
const FIRST_MODULE = /<link rel="modulepreload"|<script type="module"/;

const HEAD_END = "</head>";
const HEAD_END_BYTES = new TextEncoder().encode(HEAD_END);

const localizedChunks = new Set(buildInfo.localizedChunks);
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const devTranslationsCache = new Map<string, string>();

export const compiledTranslationsMiddleware: StartMiddleware = async (
	event,
	next,
) => {
	const response = await next();
	if (
		!response.body ||
		!response.headers.get("Content-Type")?.includes("text/html")
	) {
		return response;
	}

	const headers = new Headers(response.headers);
	headers.delete("Content-Length");

	let language: string = DEFAULT_LANGUAGE;
	const rewriteHead = (head: string) => {
		language = htmlAttribute(head, "lang") ?? DEFAULT_LANGUAGE;
		const gameLanguage = (htmlAttribute(head, "data-game-language") ??
			DEFAULT_LANGUAGE) as GameLanguageCode;
		const tags = buildInfo.compiled
			? modulePreloads(
					language,
					gameLanguage,
					event.locals.preloadedGameNamespaces ?? [],
				)
			: devTranslationsScript(language, gameLanguage);
		// at the end of the head, where the server render adds the client entry: hydration walks the nodes before it
		const withTags = insertBeforeModules(
			`${head.slice(0, -HEAD_END.length)}${tags}${HEAD_END}`,
			`${FONT_PRELOAD}${buildInfo.compiled ? gameNamesImportMap(gameLanguage) : ""}`,
		);

		return buildInfo.compiled && language !== DEFAULT_LANGUAGE
			? pointAtLanguageCopies(withTags, language)
			: withTags;
	};

	// the hydration data at the end of the body names the page's scripts too
	const rewriteRest = () =>
		buildInfo.compiled && language !== DEFAULT_LANGUAGE
			? (rest: string) => pointAtLanguageCopies(rest, language)
			: undefined;

	const body = response.body.pipeThrough(
		documentRewriter(rewriteHead, rewriteRest),
	);

	return new Response(body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
};

/**
 * The font goes after the stylesheets, which block the first paint, and ahead of the JavaScript, which doesn't.
 * Safari before 18.4 ignores an import map after the first module script or preload.
 */
function insertBeforeModules(head: string, tags: string) {
	const firstModule = head.search(FIRST_MODULE);
	const at = firstModule === -1 ? head.length - HEAD_END.length : firstModule;

	return `${head.slice(0, at)}${tags}${head.slice(at)}`;
}

function gameNamesImportMap(gameLanguage: GameLanguageCode) {
	const urls = gameModuleUrlsOf(gameLanguage);
	const imports = Object.fromEntries(
		GAME_NAMESPACES.map((namespace) => [
			gameNamesSpecifier(namespace),
			urls[namespace],
		]),
	);

	return `<script type="importmap">${JSON.stringify({ imports })}</script>`;
}

function gameModuleUrlsOf(gameLanguage: GameLanguageCode) {
	return (
		buildInfo.gameModuleUrls[gameLanguage] ??
		buildInfo.gameModuleUrls[DEFAULT_LANGUAGE]
	);
}

/**
 * Hands the document up to and including `</head>` to `rewriteHead` as text. The rest goes to the function
 * `rewriteRest` then gives, in one piece as a URL can be split between two chunks, or through untouched without one.
 */
function documentRewriter(
	rewriteHead: (head: string) => string,
	rewriteRest: () => ((rest: string) => string) | undefined,
) {
	const pending: Uint8Array[] = [];
	let pendingLength = 0;
	let done = false;
	let restRewriter: ((rest: string) => string) | undefined;
	const restChunks: Uint8Array[] = [];
	let restLength = 0;

	const passRest = (
		controller: TransformStreamDefaultController<Uint8Array>,
		chunk: Uint8Array,
	) => {
		if (!restRewriter) {
			controller.enqueue(chunk);
			return;
		}
		restChunks.push(chunk);
		restLength += chunk.length;
	};

	const flushHead = (
		controller: TransformStreamDefaultController<Uint8Array>,
		bytes: Uint8Array,
		headEnd: number,
	) => {
		controller.enqueue(
			textEncoder.encode(
				rewriteHead(textDecoder.decode(bytes.subarray(0, headEnd))),
			),
		);
		restRewriter = rewriteRest();
		if (headEnd < bytes.length) passRest(controller, bytes.subarray(headEnd));
		done = true;
	};

	return new TransformStream<Uint8Array, Uint8Array>({
		transform(chunk, controller) {
			if (done) {
				passRest(controller, chunk);
				return;
			}

			pending.push(chunk);
			pendingLength += chunk.length;
			const bytes =
				pending.length === 1 ? chunk : concat(pending, pendingLength);
			pending.length = 0;
			pending.push(bytes);

			const headEndIndex = indexOfBytes(bytes, HEAD_END_BYTES);
			if (headEndIndex !== -1) {
				flushHead(controller, bytes, headEndIndex + HEAD_END_BYTES.length);
			}
		},
		flush(controller) {
			if (restRewriter) {
				const rest = textDecoder.decode(concat(restChunks, restLength));
				controller.enqueue(textEncoder.encode(restRewriter(rest)));
			}
			if (done || pendingLength === 0) return;
			controller.enqueue(pending[0]);
		},
	});
}

function concat(chunks: Uint8Array[], length: number) {
	const bytes = new Uint8Array(length);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.length;
	}
	return bytes;
}

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array) {
	return Buffer.from(
		haystack.buffer,
		haystack.byteOffset,
		haystack.byteLength,
	).indexOf(needle);
}

function pointAtLanguageCopies(html: string, language: string) {
	return html.replace(/\/assets\/([^"'\s/]+\.js)/g, (match, file: string) =>
		localizedChunks.has(file) ? `/assets/${language}/${file}` : match,
	);
}

function modulePreloads(
	language: string,
	gameLanguage: GameLanguageCode,
	gameNamespaces: GameNamespace[],
) {
	const gameModuleUrls = gameModuleUrlsOf(gameLanguage);
	const dateFnsLocale = DATE_FNS_LOCALES[language];

	return [
		...gameNamespaces.map((namespace) => gameModuleUrls[namespace]),
		dateFnsLocale ? buildInfo.dateFnsLocaleUrls[dateFnsLocale] : undefined,
	]
		.filter((url) => url !== undefined)
		.map((url) => `<link rel="modulepreload" href="${url}">`)
		.join("");
}

function devTranslationsScript(
	language: string,
	gameLanguage: GameLanguageCode,
) {
	const cacheKey = `${language}:${gameLanguage}`;
	let script = devTranslationsCache.get(cacheKey);
	if (!script) {
		const chain = languageChain(language as GameLanguageCode);
		const siteNamespaces = Object.keys(resources[DEFAULT_LANGUAGE]).filter(
			(namespace) => !isGameNamespace(namespace),
		);
		const translations = {
			languages: chain,
			catalog: Catalogs.catalogFor(
				resources,
				chain,
				Catalogs.allEntries(resources, siteNamespaces),
			),
			game: Object.fromEntries(
				GAME_NAMESPACES.map((namespace) => [
					namespace,
					Catalogs.gameNamespaceMessages(
						resources,
						languageChain(gameLanguage),
						namespace,
					),
				]),
			),
		};
		script = `<script>window.__I18N_DEV__=${JSON.stringify(translations).replace(/</g, "\\u003c")}</script>`;
		devTranslationsCache.set(cacheKey, script);
	}

	return script;
}

function htmlAttribute(html: string, name: string) {
	const htmlTag = html.slice(0, html.indexOf(">", html.indexOf("<html")) + 1);
	return htmlTag.match(new RegExp(` ${name}="([^"]+)"`))?.[1];
}
