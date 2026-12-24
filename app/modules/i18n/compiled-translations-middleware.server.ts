/**
 * Points a rendered page (its HTML and its `Link` preload header) at the client compiled for its language
 * (`vite-i18n-plugin.ts`): the default language's chunks live in `assets/`, every other language's copies of
 * the translated chunks in `assets/<language>/`. The in-game name modules the page's routes use (in the game
 * language) and the language's date-fns locale are preloaded so the client doesn't wait for them before
 * hydrating. In development the page carries its languages' catalog instead.
 */

import { buildInfo } from "virtual:i18n-build";
import type { StartMiddleware } from "@solidjs/vite-plugin";
import * as Catalogs from "./catalog";
import {
	DEFAULT_LANGUAGE,
	GAME_NAMESPACES,
	type GameLanguageCode,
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

// Node's `fetch` and many proxies refuse a response with over 16 KB of headers
const LINK_HEADER_MAX_LENGTH = 8_000;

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
	if (response.status >= 300 && response.status < 400) {
		return withoutPreloads(response);
	}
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
					event.locals.i18nNamespaces ?? [],
				)
			: devTranslationsScript(language, gameLanguage);
		// at the end of the head, where the server render adds the client entry: hydration walks the nodes before it
		const withTags = `${head.slice(0, -HEAD_END.length)}${tags}${HEAD_END}`;

		return buildInfo.compiled && language !== DEFAULT_LANGUAGE
			? pointAtLanguageCopies(withTags, language)
			: withTags;
	};

	const body = response.body.pipeThrough(headRewriter(rewriteHead));
	const linkHeader = headers.get("Link");
	if (linkHeader && buildInfo.compiled) {
		// the rewritten head is the first chunk out, and it tells the language
		const reader = body.getReader();
		const first = await reader.read();
		headers.set(
			"Link",
			cappedLinkHeader(
				language === DEFAULT_LANGUAGE
					? linkHeader
					: pointAtLanguageCopies(linkHeader, language),
			),
		);
		return new Response(prepend(first, reader), {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
	}

	return new Response(body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
};

/** A redirect's preloads are those of the page it leaves. */
function withoutPreloads(response: Response) {
	if (!response.headers.has("Link")) return response;

	const headers = new Headers(response.headers);
	headers.delete("Link");

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

/** The preloads that fit, stylesheets being first. The ones left out are in the document's head too. */
function cappedLinkHeader(linkHeader: string) {
	if (linkHeader.length <= LINK_HEADER_MAX_LENGTH) return linkHeader;

	return linkHeader.slice(
		0,
		linkHeader.lastIndexOf(", <", LINK_HEADER_MAX_LENGTH),
	);
}

/**
 * Hands the document up to and including `</head>` (where every asset URL is) to `rewrite` as text and
 * passes the rest of the bytes through untouched.
 */
function headRewriter(rewrite: (head: string) => string) {
	const pending: Uint8Array[] = [];
	let pendingLength = 0;
	let done = false;

	const flushHead = (
		controller: TransformStreamDefaultController<Uint8Array>,
		bytes: Uint8Array,
		headEnd: number,
	) => {
		controller.enqueue(
			textEncoder.encode(
				rewrite(textDecoder.decode(bytes.subarray(0, headEnd))),
			),
		);
		if (headEnd < bytes.length) controller.enqueue(bytes.subarray(headEnd));
		done = true;
	};

	return new TransformStream<Uint8Array, Uint8Array>({
		transform(chunk, controller) {
			if (done) {
				controller.enqueue(chunk);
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
			if (done || pendingLength === 0) return;
			controller.enqueue(pending[0]);
		},
	});
}

function prepend(
	first: ReadableStreamReadResult<Uint8Array>,
	reader: ReadableStreamDefaultReader<Uint8Array>,
) {
	return new ReadableStream<Uint8Array>({
		start(controller) {
			if (first.done) controller.close();
			else controller.enqueue(first.value);
		},
		async pull(controller) {
			const { done, value } = await reader.read();
			if (done) controller.close();
			else controller.enqueue(value);
		},
		cancel(reason) {
			return reader.cancel(reason);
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
	namespaces: string[],
) {
	const gameModuleUrls =
		buildInfo.gameModuleUrls[gameLanguage] ??
		buildInfo.gameModuleUrls[DEFAULT_LANGUAGE];
	const dateFnsLocale = DATE_FNS_LOCALES[language];

	return [
		...namespaces
			.filter(isGameNamespace)
			.map((namespace) => gameModuleUrls[namespace]),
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
