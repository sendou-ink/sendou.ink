import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createInstance } from "i18next";
import { build, type Plugin, type Rolldown } from "vite";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import {
	config,
	DEFAULT_LANGUAGE,
	type LanguageCode,
	languages,
} from "./app/modules/i18n/config";
import { resources } from "./app/modules/i18n/resources.server";
import { compiledTranslations } from "./vite-i18n-plugin";

const FIXTURE_DIR = path.resolve("app/features/i18n-plugin-fixture");
const ENTRY = path.join(FIXTURE_DIR, "entry.ts");
const MUTATIONS = path.resolve("app/features/friends/api/friends-mutations.ts");
const NAMESPACES = ["common", "analyzer", "forms", "tournament", "user"];

/** Expressions as they could be written in a component, `t` being the one of `useTranslation(NAMESPACES)`. */
const EXPRESSIONS = [
	{ why: "fixed key", code: `t("common:actions.save")` },
	{ why: "key without a namespace", code: `t("actions.save")` },
	{
		why: "key of a later namespace",
		code: `t("stat.category.main")`,
	},
	{
		why: "string method on the text",
		code: `t("analyzer:damageShort").toLowerCase()`,
	},
	{
		why: "string method on a variable holding the text",
		code: `(() => { const text = t("analyzer:damageShort"); return text.toLowerCase(); })()`,
	},
	{ why: "part of the text", code: `t("common:actions.save").slice(1)` },
	{ why: "length of the text", code: `t("common:actions.save").length` },
	{
		why: "encoded text",
		code: `encodeURIComponent(t("common:actions.save"))`,
	},
	{
		why: "text in a template literal",
		code: `\`$ \${t("common:actions.save")} \\\`\``,
	},
	{
		why: "variables",
		code: `t("tournament:pre.roster.footer", { atLeastCount: 4, maxCount: "$&" })`,
	},
	{
		why: "singular",
		code: `t("analyzer:damage.toSplat", { count: 1 })`,
	},
	{
		why: "plural",
		code: `t("analyzer:damage.toSplat", { count: 3 })`,
	},
	{
		why: "key built from a variable",
		code: `["save", "cancel"].map((action) => t(\`common:actions.\${action}\`)).join()`,
	},
	{
		why: "key read from a variable",
		code: `["common:actions.save", "forms:errors.required"].map((key) => t(key)).join()`,
	},
	{
		why: "t passed on to a function",
		code: `((t) => t("common:actions.save"))(t)`,
	},
];

const MODULES: Record<string, string> = {
	[ENTRY]: `
		import { useTranslation } from "~/modules/i18n/useTranslation";
		import { befriend } from ${JSON.stringify(MUTATIONS)};
		const { t } = useTranslation(${JSON.stringify(NAMESPACES)});
		export const results = [${EXPRESSIONS.map(({ code }) => `() => ${code}`).join(",")}];
		export const mutationError = () => t(befriend());
		export const lazyPage = () => import("./page");
		export const lazyUntranslated = () => import("./untranslated");`,
	[path.join(FIXTURE_DIR, "page.ts")]: `
		import { useTranslation } from "~/modules/i18n/useTranslation";
		import { untranslated } from "./untranslated";
		const { t } = useTranslation(["common"]);
		export const text = () => t("common:actions.save") + untranslated;`,
	[path.join(FIXTURE_DIR, "untranslated.ts")]:
		`export const untranslated = "!";`,
	// what the client gets of a server function module
	[MUTATIONS]: "export const befriend = () => globalThis.serverAnswer;",
	// only the keys the build can't settle reach this one
	[path.resolve("app/modules/i18n/useTranslation")]: `
		import * as Compiled from "./compiled";
		export const useTranslation = (namespaces) => ({
			t: (key, options) => Compiled.t(key, options, namespaces),
		});`,
};

describe("compiledTranslations", () => {
	let files: Map<string, string>;
	let outDir: string;

	beforeAll(async () => {
		files = await buildFixture();
		outDir = writeToTemporaryDirectory(files);
	});

	afterAll(() => {
		fs.rmSync(outDir, { recursive: true, force: true });
	});

	describe.each(languages.map(({ code }) => code))("%s", (language) => {
		test.each(
			EXPRESSIONS.map((expression, index) => ({ ...expression, index })),
		)("gives what i18next does: $why", async ({ code, index }) => {
			const entry = await importEntry(outDir, language);

			expect(entry.results[index]()).toBe(evaluate(code, i18nextT(language)));
		});
	});

	test("has the texts of the keys a server function answers with", async () => {
		const entry = await importEntry(outDir, "de");
		vi.stubGlobal("serverAnswer", "forms:errors.cannotFriendSelf");

		expect(entry.mutationError()).toBe(
			i18nextT("de")("forms:errors.cannotFriendSelf"),
		);
	});

	test("every script a language's copy names exists", () => {
		const missing = [...files].flatMap(([fileName, code]) =>
			[...code.matchAll(/["'`]((?:\.{1,2}|assets)\/[^"'`]+\.js)["'`]/g)]
				.map(([, script]) =>
					script.startsWith("assets/")
						? script
						: path.posix.join(path.posix.dirname(fileName), script),
				)
				.filter((imported) => !files.has(imported)),
		);

		expect(missing).toEqual([]);
	});

	test("only copies the chunks with texts and the ones importing them", () => {
		const copies = [...files.keys()]
			.filter((fileName) => fileName.startsWith("assets/de/"))
			.map((fileName) => path.posix.basename(fileName).split("-")[0]);

		expect(copies).toEqual(expect.arrayContaining(["entry", "page"]));
		expect(copies).not.toContain("untranslated");
	});

	test("fails the build when a placeholder was changed before it was filled in", async () => {
		const lowercasePlaceholders: Plugin = {
			name: "lowercase-placeholders",
			renderChunk: (code) =>
				code.replace(/__TRANSLATION_\w+/g, (match) => match.toLowerCase()),
		};

		await expect(buildFixture([lowercasePlaceholders])).rejects.toThrow(
			/Translation placeholder left in assets\//,
		);
	});
});

/** The scripts of a production client build of {@link MODULES} by file name. */
async function buildFixture(plugins: Plugin[] = []) {
	vi.stubEnv("NODE_ENV", "production");

	const { output } = (await build({
		configFile: false,
		logLevel: "error",
		mode: "production",
		publicDir: false,
		resolve: { alias: { "~": path.resolve("app") } },
		plugins: [inMemoryModules(), ...plugins, compiledTranslations()],
		build: {
			write: false,
			target: "esnext",
			rolldownOptions: {
				input: { entry: ENTRY },
				preserveEntrySignatures: "strict",
			},
		},
	})) as Rolldown.RolldownOutput;

	return new Map(
		output
			.filter(({ fileName }) => fileName.endsWith(".js"))
			.map((file) => [
				file.fileName,
				file.type === "chunk" ? file.code : String(file.source),
			]),
	);
}

function inMemoryModules(): Plugin {
	return {
		name: "in-memory-modules",
		enforce: "pre",
		resolveId(source, importer) {
			const id = path.resolve(importer ? path.dirname(importer) : ".", source);
			return [id, `${id}.ts`].find((candidate) => candidate in MODULES);
		},
		load: (id) => MODULES[id],
	};
}

function writeToTemporaryDirectory(files: Map<string, string>) {
	const directory = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-plugin-"));
	fs.writeFileSync(path.join(directory, "package.json"), '{"type":"module"}');
	for (const [fileName, code] of files) {
		const file = path.join(directory, fileName);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, code);
	}

	return directory;
}

interface FixtureEntry {
	results: Array<() => unknown>;
	mutationError: () => string;
}

function importEntry(
	outDir: string,
	language: LanguageCode,
): Promise<FixtureEntry> {
	const directory = path.join(
		outDir,
		"assets",
		language === DEFAULT_LANGUAGE ? "" : language,
	);
	const entry = fs
		.readdirSync(directory)
		.find((fileName) => fileName.startsWith("entry-"))!;

	return import(
		/* @vite-ignore */ pathToFileURL(path.join(directory, entry)).href
	);
}

type LooseT = (key: string, options?: Record<string, unknown>) => string;

function i18nextT(language: LanguageCode) {
	const instance = createInstance();
	instance.init({ ...config, resources, lng: language, initAsync: false });

	return instance.getFixedT(language, NAMESPACES as never) as unknown as LooseT;
}

function evaluate(code: string, t: LooseT): unknown {
	return new Function("t", `return ${code}`)(t);
}
