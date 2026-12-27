/**
 * The browser side of compiled translations. The client is built once per site language
 * (`vite-i18n-plugin.ts`): a `t("ns:key")` with a fixed key is replaced by its text at build time, so
 * what is left here are the lookups the build can't settle: texts with variables, plurals, keys built at
 * runtime (looked up in the texts each loaded module could produce, see {@link add}) and in-game names, which
 * follow the game language and are loaded as one module per namespace. In development nothing is
 * compiled: the server puts every text of the page's languages in the HTML.
 *
 * Lookups follow i18next's rules: the namespaces in order, each language of the fallback chain in order,
 * the most specific plural form first, an empty text counts as missing and a missing key returns itself.
 */

import type { Catalog } from "./catalog";

export interface DevTranslations {
	languages: string[];
	catalog: Catalog;
	game: Record<string, Record<string, string>>;
}

type Options = Record<string, unknown> | undefined;

/** Filled in by the build (`vite-i18n-plugin.ts`), once per site language. */
declare const __TRANSLATION_languages__: string;

const DEFAULT_NAMESPACE = "common";
const GAME_NAMESPACES = new Set([
	"game-badges",
	"game-misc",
	"gear",
	"weapons",
]);

const gameMessages: Record<string, Record<string, string>> = {};
const addedCatalogs: string[] = [];
const pluralRules = new Map<string, Intl.PluralRules>();

let state: { languages: string[]; catalog: Catalog } | undefined;

/** Sets the texts of a page outside the app, which no build compiled them into (the docs site's components showcase). */
export function provide(provided: DevTranslations) {
	Object.assign(gameMessages, provided.game);
	state = { languages: provided.languages, catalog: provided.catalog };
}

/** The site's language followed by the languages it falls back to. */
export function languages(): string[] {
	return translations().languages;
}

/**
 * Adds the texts a module could look up with keys built at runtime, called by the module when it loads.
 * @public
 */
export function add(encodedCatalog: string) {
	addedCatalogs.push(encodedCatalog);
}

/**
 * Makes a namespace of in-game names available, called by its module when it loads.
 * @public
 */
export function registerGameNamespace(
	namespace: string,
	messages: Record<string, string>,
) {
	gameMessages[namespace] = messages;
}

/**
 * In-game name, `key` itself when there is none.
 * @public
 */
export function g(namespace: string, key: string): string {
	if (import.meta.env.DEV) translations();
	return gameMessages[namespace]?.[key] || key;
}

/**
 * Fills the `{{variables}}` of a text from the options of a `t` call.
 * @public
 */
export function f(message: string, options: Options): string {
	if (!options || message.indexOf("{{") === -1) return message;

	return message.replace(/\{\{-?(.+?)\}\}/g, (match, variable: string) => {
		const name = variable.split(",")[0].trim();
		const value = variableValue(options, name);
		if (value === undefined) {
			return Object.hasOwn(options, name) ? "" : match;
		}

		return value === null ? "" : String(value);
	});
}

/** `t` of a key with plural forms or only known at runtime. */
export function t(
	key: string,
	options?: Options,
	namespaces?: readonly string[],
): string {
	return translate(translations().catalog, key, options, namespaces);
}

export function exists(key: string, namespaces?: readonly string[]): boolean {
	const { namespaces: lookupNamespaces, key: lookupKey } = splitKey(
		key,
		namespaces,
	);

	return lookupNamespaces.some(
		(namespace) =>
			find(translations().catalog, namespace, lookupKey, undefined) !==
			undefined,
	);
}

function translate(
	catalog: Catalog,
	key: string,
	options: Options,
	namespaces: readonly string[] | undefined,
): string {
	const split = splitKey(key, namespaces);
	for (const namespace of split.namespaces) {
		const message = find(catalog, namespace, split.key, options);
		if (message !== undefined) return f(message, options);
	}

	return split.key;
}

function splitKey(key: string, namespaces: readonly string[] | undefined) {
	if (key.indexOf(":") === -1 || looksLikeNaturalLanguage(key)) {
		return {
			namespaces: namespaces?.length ? namespaces : [DEFAULT_NAMESPACE],
			key,
		};
	}

	const [namespace, ...rest] = key.split(":");
	return { namespaces: [namespace], key: rest.join(".") };
}

const NATURAL_LANGUAGE_CHARACTERS = /[ ,?!;]/;

/** i18next's rule: a key with these characters (before its first `.`) is text, its colons no namespace separator ("Use HH:MM:SS"). */
function looksLikeNaturalLanguage(key: string) {
	if (!NATURAL_LANGUAGE_CHARACTERS.test(key)) return false;

	const keySeparatorIndex = key.indexOf(".");
	return !(
		keySeparatorIndex > 0 &&
		!NATURAL_LANGUAGE_CHARACTERS.test(key.slice(0, keySeparatorIndex))
	);
}

function find(
	catalog: Catalog,
	namespace: string,
	key: string,
	options: Options,
): string | undefined {
	const count = options?.count;
	const isPlural = count !== undefined && typeof count !== "string";
	const chain = translations().languages;

	if (GAME_NAMESPACES.has(namespace)) {
		const messages = gameMessages[namespace];
		if (!messages) return undefined;
		if (isPlural) {
			if (count === 0 && messages[`${key}_zero`]) {
				return messages[`${key}_zero`];
			}
			const plural =
				messages[`${key}_${pluralRule(chain[0]).select(count as number)}`];
			if (plural) return plural;
		}

		return messages[key] || undefined;
	}

	for (let index = 0; index < chain.length; index++) {
		if (isPlural) {
			if (count === 0) {
				const zero = catalog[`${namespace}:${key}_zero`]?.[index];
				if (zero) return zero;
			}
			const suffix = pluralRule(chain[index]).select(count as number);
			const plural = catalog[`${namespace}:${key}_${suffix}`]?.[index];
			if (plural) return plural;
		}
		const message = catalog[`${namespace}:${key}`]?.[index];
		if (message) return message;
	}

	return undefined;
}

function variableValue(options: Record<string, unknown>, name: string) {
	if (name in options) return options[name];

	let value: unknown = options;
	for (const part of name.split(".")) {
		if (value === null || typeof value !== "object") return undefined;
		value = (value as Record<string, unknown>)[part];
	}

	return value;
}

function pluralRule(language: string) {
	let rule = pluralRules.get(language);
	if (!rule) {
		rule = new Intl.PluralRules(language);
		pluralRules.set(language, rule);
	}

	return rule;
}

function translations() {
	if (state) {
		if (addedCatalogs.length > 0) {
			for (const encoded of addedCatalogs) {
				Object.assign(state.catalog, JSON.parse(encoded));
			}
			addedCatalogs.length = 0;
		}
		return state;
	}

	if (import.meta.env.DEV) {
		const dev = (window as unknown as { __I18N_DEV__: DevTranslations })
			.__I18N_DEV__;
		Object.assign(gameMessages, dev.game);
		state = { languages: dev.languages, catalog: dev.catalog };
	} else {
		state = { languages: JSON.parse(__TRANSLATION_languages__), catalog: {} };
	}

	return translations();
}
