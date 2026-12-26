/**
 * Translation catalogs of the compiled client (`vite-i18n-plugin.ts`, read by `compiled.ts`): the
 * texts the browser looks up at runtime, made from the locale files the same way i18next resolves them on
 * the server (the language's fallback chain, an empty text counting as missing, in-game names in the game
 * language merged over the languages it falls back to). Languages are given as fallback chains
 * (`languageChain()` of `./config`).
 */
/** Translations by `namespace:key`, one text per language of the fallback chain ("" where missing). */
export type Catalog = Record<string, string[]>;

/** Locale files: language → namespace → key → text. */
export type LocaleResources = Record<
	string,
	Partial<Record<string, Record<string, string>>>
>;

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/** Catalog of the entries (`namespace:key`) for the site language's fallback chain. */
export function catalogFor(
	resources: LocaleResources,
	chain: readonly string[],
	entries: Iterable<string>,
): Catalog {
	const catalog: Catalog = {};
	for (const entry of entries) {
		const separator = entry.indexOf(":");
		const namespace = entry.slice(0, separator);
		const key = entry.slice(separator + 1);
		const texts = chain.map(
			(chainLanguage) => resources[chainLanguage]?.[namespace]?.[key] ?? "",
		);
		while (texts.length > 0 && !texts[texts.length - 1]) texts.pop();
		if (texts.length > 0) catalog[entry] = texts;
	}

	return catalog;
}

/** Every entry of the namespaces, what the development server puts in the page. */
export function allEntries(
	resources: LocaleResources,
	namespaces: readonly string[],
): string[] {
	const entries = new Set<string>();
	for (const languageResources of Object.values(resources)) {
		for (const [namespace, messages] of Object.entries(languageResources)) {
			if (!namespaces.includes(namespace) || !messages) continue;
			for (const key of Object.keys(messages))
				entries.add(`${namespace}:${key}`);
		}
	}

	return [...entries];
}

/**
 * Text of the key for the site language as i18next resolves it: the namespaces in order, each through the
 * language's fallback chain. `undefined` when no language has it.
 * @public
 */
export function resolveMessage(
	resources: LocaleResources,
	chain: readonly string[],
	namespaces: readonly string[],
	key: string,
): string | undefined {
	for (const namespace of namespaces) {
		for (const chainLanguage of chain) {
			const text = resources[chainLanguage]?.[namespace]?.[key];
			if (text) return text;
		}
	}

	return undefined;
}

/**
 * Whether a key has plural forms (`key_one`, `key_other`…) in any language.
 * @public
 */
export function isPluralKey(
	resources: LocaleResources,
	namespace: string,
	key: string,
): boolean {
	return pluralEntries(resources, namespace, key).length > 1;
}

/**
 * The key and its plural forms that some language has, as catalog entries.
 * @public
 */
export function pluralEntries(
	resources: LocaleResources,
	namespace: string,
	key: string,
): string[] {
	const entries = new Set<string>([`${namespace}:${key}`]);
	for (const languageResources of Object.values(resources)) {
		const messages = languageResources[namespace];
		if (!messages) continue;
		for (const candidate of Object.keys(messages)) {
			if (
				candidate.startsWith(key) &&
				candidate.length > key.length &&
				PLURAL_SUFFIX.test(candidate) &&
				candidate.replace(PLURAL_SUFFIX, "") === key
			) {
				entries.add(`${namespace}:${candidate}`);
			}
		}
	}

	return [...entries];
}

/** In-game names of the namespace in the game language, merged over the languages it falls back to. */
export function gameNamespaceMessages(
	resources: LocaleResources,
	gameLanguageChain: readonly string[],
	namespace: string,
): Record<string, string> {
	return Object.assign(
		{},
		...gameLanguageChain
			.toReversed()
			.map((language) => resources[language]?.[namespace] ?? {}),
	);
}
