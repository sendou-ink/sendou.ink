import fs from "node:fs";
import path from "node:path";
import { createInstance, type Resource } from "i18next";
import { describe, expect, test, vi } from "vitest";
import * as Catalogs from "./catalog";
import {
	config,
	DEFAULT_LANGUAGE,
	isGameNamespace,
	type LanguageCode,
	languageChain,
	languages,
} from "./config";

const LOCALES_DIR = path.join(process.cwd(), "locales");
const COUNTS = [0, 1, 2, 3, 5, 11, 21, 1.5];
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

const resources = readLocales();
const siteNamespaces = Object.keys(resources[DEFAULT_LANGUAGE]).filter(
	(namespace) => !isGameNamespace(namespace),
);

describe("compiled translations", () => {
	test.each(languages.map(({ code }) => code))(
		"%s texts are the ones i18next gives",
		async (language) => {
			const i18next = createInstance();
			await i18next.init({
				...config,
				resources: resources as Resource,
				lng: language,
				initAsync: false,
			});
			const chain = languageChain(language);
			const Compiled = await compiledRuntime(language);
			const i18nextT = i18next.t.bind(i18next) as unknown as (
				key: string,
				options?: Record<string, unknown>,
			) => string;

			const mismatches: string[] = [];
			const expectSame = (label: string, actual: string, expected: string) => {
				if (actual !== expected) {
					mismatches.push(`${label}: got "${actual}", i18next "${expected}"`);
				}
			};

			for (const namespace of siteNamespaces) {
				for (const key of namespaceKeys(namespace)) {
					const fullKey = `${namespace}:${key}`;
					const expectedPlain = i18nextT(fullKey);
					expectSame(
						`${fullKey} compiled`,
						Catalogs.resolveMessage(resources, chain, [namespace], key) ?? key,
						expectedPlain,
					);
					expectSame(`${fullKey} runtime`, Compiled.t(fullKey), expectedPlain);

					const variables = variablesOf(namespace, key);
					const options = Object.fromEntries(
						variables.map((variable) => [variable, `«${variable}»`]),
					);
					expectSame(
						`${fullKey} with variables`,
						Compiled.f(Compiled.t(fullKey), options),
						i18nextT(fullKey, options),
					);

					if (isPlural(namespace, key)) {
						for (const count of COUNTS) {
							expectSame(
								`${fullKey} count ${count}`,
								Compiled.t(fullKey, { ...options, count }),
								i18nextT(fullKey, { ...options, count }),
							);
						}
					}
				}
			}

			expect(mismatches).toEqual([]);
		},
	);

	test("a key without namespace is looked up in the namespaces in order", async () => {
		const Compiled = await compiledRuntime(DEFAULT_LANGUAGE);

		expect(Compiled.t("actions.save", undefined, ["builds", "common"])).toBe(
			resources.en.common?.["actions.save"],
		);
	});

	test("a missing key returns the key without its namespace", async () => {
		const Compiled = await compiledRuntime(DEFAULT_LANGUAGE);

		expect(Compiled.t("common:no.such.key")).toBe("no.such.key");
	});

	test("a variable that was passed as undefined is left empty, one not passed is kept", async () => {
		const Compiled = await compiledRuntime(DEFAULT_LANGUAGE);

		expect(Compiled.f("{{a}} and {{b}}", { a: undefined })).toBe(" and {{b}}");
	});
});

async function compiledRuntime(language: LanguageCode) {
	const chain = languageChain(language);
	vi.stubGlobal("window", {
		__I18N_DEV__: {
			languages: chain,
			catalog: Catalogs.catalogFor(
				resources,
				chain,
				Catalogs.allEntries(resources, siteNamespaces),
			),
			game: {},
		},
	});
	vi.resetModules();

	const Compiled = await import("./compiled.solid");
	// reads the catalog off window once, so the stub needn't outlive this
	Compiled.languages();
	vi.unstubAllGlobals();

	return Compiled;
}

function namespaceKeys(namespace: string) {
	const keys = new Set<string>();
	for (const languageResources of Object.values(resources)) {
		for (const key of Object.keys(languageResources[namespace] ?? {})) {
			keys.add(key.replace(PLURAL_SUFFIX, ""));
		}
	}

	return keys;
}

function isPlural(namespace: string, key: string) {
	return Catalogs.isPluralKey(resources, namespace, key);
}

function variablesOf(namespace: string, key: string) {
	const variables = new Set<string>();
	for (const languageResources of Object.values(resources)) {
		for (const [candidate, text] of Object.entries(
			languageResources[namespace] ?? {},
		)) {
			if (candidate.replace(PLURAL_SUFFIX, "") !== key) continue;
			for (const match of text.matchAll(/\{\{-?(.+?)\}\}/g)) {
				const variable = match[1].split(",")[0].trim();
				if (variable !== "count") variables.add(variable);
			}
		}
	}

	return [...variables];
}

function readLocales(): Catalogs.LocaleResources {
	const result: Catalogs.LocaleResources = {};
	for (const language of fs.readdirSync(LOCALES_DIR)) {
		const directory = path.join(LOCALES_DIR, language);
		if (!fs.statSync(directory).isDirectory()) continue;
		result[language] = {};
		for (const file of fs.readdirSync(directory)) {
			if (!file.endsWith(".json")) continue;
			result[language][file.replace(/\.json$/, "")] = JSON.parse(
				fs.readFileSync(path.join(directory, file), "utf8"),
			);
		}
	}

	return result;
}
