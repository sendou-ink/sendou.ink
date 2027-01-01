/**
 * Compiles translations into the client so the browser runs no i18next: `t("ns:key")` with a fixed key
 * becomes the text itself, a key with variables or plural forms a call of the small runtime in
 * `app/modules/i18n/compiled.ts` with just the texts it can need. The client is built once and then
 * written out per site language (`assets/<language>/…` next to the default language's `assets/…`, only the
 * chunks with texts or importing such chunks); the server points the page at its language's copies
 * (`compiled-translations-middleware.server.ts`). In-game names follow the game language, which is not the
 * site's, so they stay data: one module per game language and namespace, picked by the import map the server
 * puts in the page (a top-level `await import()` would pick it too, but breaks pages on Safari, see
 * `noTopLevelAwaitInImportedChunks` in `vite.config.ts`).
 *
 * Only production client builds are compiled. The server renders with i18next and the development client
 * looks texts up from a catalog the server puts in the page.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import MagicString from "magic-string";
import { parseSync, visitorKeys } from "oxc-parser";
import type { Plugin, Rollup } from "vite";
import * as Catalogs from "./app/modules/i18n/catalog.ts";
import {
	DEFAULT_LANGUAGE,
	GAME_NAMESPACES,
	type GameLanguageCode,
	type GameNamespace,
	gameLanguages,
	gameNamesSpecifier,
	isGameNamespace,
	languageChain,
	languages,
} from "./app/modules/i18n/config.ts";

const APP_DIR = `${path.resolve("app")}/`;
const LOCALES_DIR = path.resolve("locales");
const RUNTIME_PATH = path.resolve("app/modules/i18n/compiled.ts");
const USE_TRANSLATION_SOURCE = /(^|\/)useTranslation(\.tsx)?$/;
const GAME_MODULE_PREFIX = "virtual:i18n-game/";
const GAME_NAMES_SPECIFIERS = new Set<string>(
	GAME_NAMESPACES.map(gameNamesSpecifier),
);
const BUILD_INFO_ID = "virtual:i18n-build";
/** Where the client build leaves what the server build needs to know of it, next to Vite's manifest. */
const BUILD_INFO_FILE = ".vite/i18n-build.json";
const DATE_FNS_LOCALE_MODULE = /\/date-fns\/locale\/([\w-]+)\.[cm]?js$/;
const RUNTIME_NAME = "__i18n";
/**
 * Stands for a text until the chunks are written per language. An undeclared global and not a string literal: the
 * minifier runs in between and would compute with the literal (`"…".toLowerCase()`) instead of the text.
 */
const PLACEHOLDER = /\b__TRANSLATION_([a-z0-9]+)__(?![\w$])/g;
const PLACEHOLDER_LEFTOVER = /__TRANSLATION_\w*/i;
const DEFAULT_NAMESPACE = "common";
const SITE_LANGUAGES: string[] = languages.map((language) => language.code);
const SCOPE_TYPES = new Set([
	"Program",
	"BlockStatement",
	"StaticBlock",
	"ForStatement",
	"ForInStatement",
	"ForOfStatement",
	"CatchClause",
	"FunctionDeclaration",
	"FunctionExpression",
	"ArrowFunctionExpression",
]);
const FUNCTION_TYPES = new Set([
	"FunctionDeclaration",
	"FunctionExpression",
	"ArrowFunctionExpression",
]);

type Descriptor =
	| { kind: "message"; namespaces: string[]; key: string }
	| { kind: "catalog"; entries: string[] }
	| { kind: "languages" };

type Binding =
	| { kind: "translation"; namespaces: string[] | undefined }
	| { kind: "other" };

type AnyNode = any;

/** What the build tells the server: which client chunks have a copy per site language, and the URLs of the modules a page in a language needs. */
interface CompiledTranslationsBuildInfo {
	compiled: boolean;
	localizedChunks: string[];
	gameModuleUrls: Record<string, Record<string, string>>;
	dateFnsLocaleUrls: Record<string, string>;
}

export function compiledTranslations(): Plugin {
	let isBuild = false;
	let buildInfoFile = "";
	const resources = readLocales();
	const siteNamespaces = Object.keys(resources[DEFAULT_LANGUAGE] ?? {}).filter(
		(namespace) => !isGameNamespace(namespace),
	);
	const keyIndex = siteKeyIndex(resources, siteNamespaces);
	const gameAssets = gameModuleAssets(resources);
	const descriptors = new Map<string, Descriptor>();
	const moduleDescriptors = new Map<string, Set<string>>();
	const values = new Map<string, string>();

	const describe = (descriptor: Descriptor) => {
		const id =
			descriptor.kind === "languages"
				? descriptor.kind
				: shortHash(JSON.stringify(descriptor));
		descriptors.set(id, descriptor);
		return id;
	};

	const valueFor = (id: string, language: string) => {
		const cacheKey = `${language}\u0000${id}`;
		let value = values.get(cacheKey);
		if (value !== undefined) return value;

		const descriptor = descriptors.get(id);
		if (!descriptor) throw new Error(`Unknown translation placeholder ${id}`);
		value = descriptorValue(descriptor, language);
		values.set(cacheKey, value);
		return value;
	};

	const descriptorValue = (descriptor: Descriptor, language: string) => {
		switch (descriptor.kind) {
			case "message":
				return (
					Catalogs.resolveMessage(
						resources,
						chainOf(language),
						descriptor.namespaces,
						descriptor.key,
					) ?? descriptor.key
				);
			case "catalog":
				return JSON.stringify(
					Catalogs.catalogFor(resources, chainOf(language), descriptor.entries),
				);
			case "languages":
				return JSON.stringify(chainOf(language));
		}
	};

	return {
		name: "compiled-translations",
		enforce: "post",
		config(_config, env) {
			isBuild = env.command === "build";
		},
		configResolved(config) {
			buildInfoFile = path.resolve(
				config.root,
				config.environments.client?.build.outDir ?? "dist/client",
				BUILD_INFO_FILE,
			);
		},
		resolveId(source) {
			if (source === BUILD_INFO_ID) return `\0${BUILD_INFO_ID}`;
			if (source.startsWith(GAME_MODULE_PREFIX)) return `\0${source}`;
			if (GAME_NAMES_SPECIFIERS.has(source)) {
				return { id: source, external: true };
			}
			return null;
		},
		load(id) {
			if (id === `\0${BUILD_INFO_ID}`) {
				const clientInfo: Pick<
					CompiledTranslationsBuildInfo,
					"localizedChunks" | "dateFnsLocaleUrls"
				> = isBuild
					? JSON.parse(fs.readFileSync(buildInfoFile, "utf8"))
					: { localizedChunks: [], dateFnsLocaleUrls: {} };
				const info: CompiledTranslationsBuildInfo = {
					compiled: isBuild,
					...clientInfo,
					gameModuleUrls: Object.fromEntries(
						Object.entries(gameAssets).map(([language, namespaces]) => [
							language,
							Object.fromEntries(
								Object.entries(namespaces).map(([namespace, asset]) => [
									namespace,
									`/${asset.fileName}`,
								]),
							),
						]),
					),
				};
				return `export const buildInfo = ${JSON.stringify(info)};`;
			}
			if (id.startsWith(`\0${GAME_MODULE_PREFIX}`)) {
				const namespace = id.slice(`\0${GAME_MODULE_PREFIX}`.length);
				return [
					`import { registerGameNamespace } from ${JSON.stringify(RUNTIME_PATH)};`,
					`import names from ${JSON.stringify(gameNamesSpecifier(namespace as GameNamespace))};`,
					`registerGameNamespace(${JSON.stringify(namespace)}, names);`,
				].join("\n");
			}
			return null;
		},
		transform: {
			order: "post",
			handler(code, id) {
				if (!isBuild || this.environment.config.consumer !== "client") {
					return null;
				}
				const file = id.split("?")[0];
				if (!file.startsWith(APP_DIR) || !/\.[jt]sx?$/.test(file)) return null;

				if (file === RUNTIME_PATH) {
					describe({ kind: "languages" });
					moduleDescriptors.set(id, new Set(["languages"]));
					return null;
				}

				const compiled = compileModule({
					code: /\/app\/features\/[^/]+\/api\/[^/]+\.ts$/.test(file)
						? `${code}\nvoid ${JSON.stringify(serverModuleKeys(file))};`
						: code,
					file,
					keyIndex,
					resources,
					siteNamespaces,
					describe,
					warn: (message) => this.warn(message),
				});
				if (!compiled) return null;

				moduleDescriptors.set(id, compiled.descriptorIds);
				return { code: compiled.code, map: compiled.map };
			},
		},
		augmentChunkHash(chunk) {
			if (this.environment.config.consumer !== "client" || !isBuild) return;

			const ids = new Set<string>();
			for (const moduleId of chunk.moduleIds) {
				for (const id of moduleDescriptors.get(moduleId) ?? []) ids.add(id);
			}
			if (ids.size === 0) return;

			return shortHash(
				[...ids]
					.sort(compareStrings)
					.flatMap((id) =>
						SITE_LANGUAGES.map((language) => valueFor(id, language)),
					)
					.join("\u0000"),
			);
		},
		generateBundle: {
			order: "post",
			handler(_options, bundle) {
				if (this.environment.config.consumer !== "client" || !isBuild) return;

				for (const namespaces of Object.values(gameAssets)) {
					for (const asset of Object.values(namespaces)) {
						this.emitFile({
							type: "asset",
							fileName: asset.fileName,
							source: asset.source,
						});
					}
				}

				const chunks = Object.values(bundle).filter(
					(output): output is Rollup.OutputChunk => output.type === "chunk",
				);
				const localized = localizedChunkSet(chunks);
				this.emitFile({
					type: "asset",
					fileName: BUILD_INFO_FILE,
					source: JSON.stringify({
						localizedChunks: [...localized].map((fileName) =>
							path.posix.basename(fileName),
						),
						dateFnsLocaleUrls: Object.fromEntries(
							chunks.flatMap((chunk) => {
								const locale = chunk.facadeModuleId?.match(
									DATE_FNS_LOCALE_MODULE,
								)?.[1];
								return locale ? [[locale, `/${chunk.fileName}`]] : [];
							}),
						),
					}),
				});

				for (const chunk of chunks) {
					if (!localized.has(chunk.fileName)) continue;
					if (path.posix.dirname(chunk.fileName) !== "assets") {
						this.error(
							`Translated chunk outside assets/ can't be copied per language: ${chunk.fileName}`,
						);
					}
					if (chunk.code.includes("__VITE_PRELOAD__")) {
						this.error(
							"Translations were filled in before Vite's preload list",
						);
					}

					const original = chunk.code;
					for (const language of SITE_LANGUAGES) {
						const code = fillPlaceholders(original, (id) =>
							valueFor(id, language),
						);
						const leftover = code.match(PLACEHOLDER_LEFTOVER);
						if (leftover) {
							this.error(
								`Translation placeholder left in ${chunk.fileName}: ${leftover[0]}`,
							);
						}
						if (language === DEFAULT_LANGUAGE) {
							chunk.code = code;
							continue;
						}
						this.emitFile({
							type: "asset",
							fileName: `assets/${language}/${path.posix.basename(chunk.fileName)}`,
							source: pointAtLanguageCopies(code, language, localized),
						});
					}
				}
			},
		},
	};
}

interface CompileModuleArgs {
	code: string;
	file: string;
	keyIndex: Map<string, string[]>;
	resources: Catalogs.LocaleResources;
	siteNamespaces: string[];
	describe: (descriptor: Descriptor) => string;
	warn: (message: string) => void;
}

function compileModule(args: CompileModuleArgs) {
	const { code, file } = args;
	const program = parseSync(file, code, { lang: "js" }).program as AnyNode;
	const useTranslationNames = useTranslationImportNames(program);
	const scopes = collectBindings(program, useTranslationNames);

	const output = new MagicString(code);
	const descriptorIds = new Set<string>();
	const gameImports = new Set<string>();
	const skipLiterals = new Set<AnyNode>();
	const literals = new Set<string>();
	const templates = new Map<string, string[]>();
	const runtimeEntries = new Set<string>();
	let compiledCalls = 0;

	const placeholder = (descriptor: Descriptor) => {
		const id = args.describe(descriptor);
		descriptorIds.add(id);
		return `__TRANSLATION_${id}__`;
	};

	const compileCall = (
		node: AnyNode,
		binding: Binding & { kind: "translation" },
	) => {
		const [keyArgument, optionsArgument, ...rest] = node.arguments as AnyNode[];
		if (
			!keyArgument ||
			rest.length > 0 ||
			keyArgument.type === "SpreadElement" ||
			optionsArgument?.type === "SpreadElement"
		) {
			return false;
		}

		const target = callTarget(keyArgument, binding, args.siteNamespaces);
		if (!target) {
			for (const namespace of binding.namespaces ?? []) {
				if (isGameNamespace(namespace)) gameImports.add(namespace);
			}
			return false;
		}

		const calleeStart = node.callee.start;
		const withOptions = (expression: string) =>
			optionsArgument ? `${RUNTIME_NAME}.f(${expression}` : expression;

		const gameNamespaces = target.namespaces.filter(isGameNamespace);
		if (gameNamespaces.length > 0 && target.namespaces.length > 1) {
			for (const namespace of gameNamespaces) gameImports.add(namespace);
			return false;
		}
		if (gameNamespaces.length > 0) {
			const namespace = target.namespaces[0];
			gameImports.add(namespace);

			if (keyArgument.type === "Literal") {
				const expression = `${RUNTIME_NAME}.g(${JSON.stringify(namespace)}, ${JSON.stringify(target.key)})`;
				if (optionsArgument) {
					output.overwrite(
						calleeStart,
						keyArgument.end,
						withOptions(expression),
					);
				} else {
					output.overwrite(node.start, node.end, expression);
				}
			} else {
				output.overwrite(
					calleeStart,
					keyArgument.start,
					`${optionsArgument ? `${RUNTIME_NAME}.f(` : ""}${RUNTIME_NAME}.g(${JSON.stringify(namespace)}, `,
				);
				if (target.prefixLength > 0) {
					output.remove(
						keyArgument.quasis[0].start,
						keyArgument.quasis[0].start + target.prefixLength,
					);
				}
				if (optionsArgument) output.appendLeft(keyArgument.end, ")");
			}
			skipLiterals.add(keyArgument);
			compiledCalls++;
			return true;
		}

		const namespaceListArgument = target.explicitNamespace
			? ""
			: `, ${JSON.stringify(target.namespaces)}`;

		if (keyArgument.type === "Literal") {
			const isPlural =
				optionsArgument !== undefined &&
				target.namespaces.some((namespace) =>
					Catalogs.isPluralKey(args.resources, namespace, target.key),
				);
			if (isPlural) {
				for (const namespace of target.namespaces) {
					for (const entry of Catalogs.pluralEntries(
						args.resources,
						namespace,
						target.key,
					)) {
						runtimeEntries.add(entry);
					}
				}
				output.overwrite(calleeStart, keyArgument.start, `${RUNTIME_NAME}.t(`);
				output.appendLeft(optionsArgument.end, namespaceListArgument);
			} else {
				if (
					!target.namespaces.some((namespace) =>
						args.keyIndex.get(target.key)?.includes(namespace),
					)
				) {
					args.warn(
						`${path.relative(".", file)}: no translation for "${keyArgument.value}" in ${target.namespaces.join(", ")}`,
					);
				}
				const message = placeholder({
					kind: "message",
					namespaces: target.namespaces,
					key: target.key,
				});
				if (optionsArgument) {
					output.overwrite(
						calleeStart,
						keyArgument.end,
						`${RUNTIME_NAME}.f(${message}`,
					);
				} else {
					output.overwrite(node.start, node.end, message);
				}
			}
		} else {
			const pattern = templatePattern(target.quasis);
			for (const namespace of target.namespaces) {
				for (const key of args.keyIndex.get(`\u0000${namespace}`) ?? []) {
					if (pattern.test(key)) runtimeEntries.add(`${namespace}:${key}`);
				}
			}
			output.overwrite(calleeStart, keyArgument.start, `${RUNTIME_NAME}.t(`);
			if (optionsArgument) {
				output.appendLeft(optionsArgument.end, namespaceListArgument);
			} else if (namespaceListArgument) {
				output.appendLeft(
					keyArgument.end,
					`, undefined${namespaceListArgument}`,
				);
			}
		}

		skipLiterals.add(keyArgument);
		compiledCalls++;
		return true;
	};

	walkScoped(program, scopes, (node, resolve) => {
		if (
			node.type === "CallExpression" &&
			node.callee.type === "Identifier" &&
			node.optional !== true
		) {
			const binding = resolve(node.callee.name);
			if (binding?.kind === "translation") compileCall(node, binding);
		}
		if (
			node.type === "Literal" &&
			typeof node.value === "string" &&
			!skipLiterals.has(node)
		) {
			literals.add(node.value);
			const namespace = node.value.split(":")[0];
			if (node.value.includes(":") && isGameNamespace(namespace)) {
				gameImports.add(namespace);
			}
		}
		if (node.type === "TemplateLiteral" && !skipLiterals.has(node)) {
			const quasis = node.quasis.map(
				(quasi: AnyNode) => quasi.value.cooked ?? "",
			);
			templates.set(JSON.stringify(quasis), quasis);
		}
	});

	for (const entry of harvest(literals, templates, args.keyIndex)) {
		runtimeEntries.add(entry);
	}
	if (
		compiledCalls === 0 &&
		gameImports.size === 0 &&
		runtimeEntries.size === 0
	) {
		return null;
	}

	output.prepend(
		[
			`import * as ${RUNTIME_NAME} from ${JSON.stringify(RUNTIME_PATH)};`,
			...[...gameImports].map(
				(namespace) =>
					`import ${JSON.stringify(`${GAME_MODULE_PREFIX}${namespace}`)};`,
			),
			...(runtimeEntries.size > 0
				? [
						`${RUNTIME_NAME}.add(${placeholder({ kind: "catalog", entries: [...runtimeEntries].sort(compareStrings) })});`,
					]
				: []),
			"",
		].join("\n"),
	);

	return {
		code: output.toString(),
		map: output.generateMap({ hires: "boundary", source: file }),
		descriptorIds,
	};
}

interface CallTarget {
	namespaces: string[];
	explicitNamespace: boolean;
	key: string;
	quasis: string[];
	prefixLength: number;
}

/** The namespaces and key of a `t` call's key argument, `null` when the build can't know them. */
function callTarget(
	keyArgument: AnyNode,
	binding: Binding & { kind: "translation" },
	siteNamespaces: string[],
): CallTarget | null {
	const isKnownNamespace = (namespace: string) =>
		siteNamespaces.includes(namespace) || isGameNamespace(namespace);

	if (keyArgument.type === "Literal" && typeof keyArgument.value === "string") {
		const value: string = keyArgument.value;
		if (value.includes(":")) {
			const [namespace, ...rest] = value.split(":");
			if (!isKnownNamespace(namespace)) return null;
			return {
				namespaces: [namespace],
				explicitNamespace: true,
				key: rest.join("."),
				quasis: [],
				prefixLength: 0,
			};
		}
		if (!binding.namespaces) return null;
		return {
			namespaces: binding.namespaces,
			explicitNamespace: false,
			key: value,
			quasis: [],
			prefixLength: 0,
		};
	}

	if (keyArgument.type === "TemplateLiteral") {
		const quasis: string[] = keyArgument.quasis.map(
			(quasi: AnyNode) => quasi.value.cooked ?? "",
		);
		if (quasis.some((quasi) => quasi.includes(":") && quasi !== quasis[0])) {
			return null;
		}
		const separator = quasis[0].indexOf(":");
		if (separator > -1) {
			const namespace = quasis[0].slice(0, separator);
			if (
				!isKnownNamespace(namespace) ||
				quasis[0].includes(":", separator + 1)
			) {
				return null;
			}
			const rest = [quasis[0].slice(separator + 1), ...quasis.slice(1)];
			if (rest.every((quasi) => quasi === "")) return null;
			return {
				namespaces: [namespace],
				explicitNamespace: true,
				key: "",
				quasis: rest,
				prefixLength: separator + 1,
			};
		}
		if (!binding.namespaces || quasis.every((quasi) => quasi === "")) {
			return null;
		}
		return {
			namespaces: binding.namespaces,
			explicitNamespace: false,
			key: "",
			quasis,
			prefixLength: 0,
		};
	}

	return null;
}

function useTranslationImportNames(program: AnyNode) {
	const names = new Set<string>();
	for (const statement of program.body) {
		if (statement.type !== "ImportDeclaration") continue;
		if (!USE_TRANSLATION_SOURCE.test(statement.source.value)) continue;
		for (const specifier of statement.specifiers) {
			if (
				specifier.type === "ImportSpecifier" &&
				(specifier.imported.name ?? specifier.imported.value) ===
					"useTranslation"
			) {
				names.add(specifier.local.name);
			}
		}
	}

	return names;
}

/** The bindings each scope declares: `t` of `useTranslation(…)` with its namespaces, a `t` parameter (namespaces unknown) or anything else. */
function collectBindings(program: AnyNode, useTranslationNames: Set<string>) {
	const scopes = new Map<AnyNode, Map<string, Binding>>();
	const declare = (scope: AnyNode, name: string, binding: Binding) => {
		let bindings = scopes.get(scope);
		if (!bindings) {
			bindings = new Map();
			scopes.set(scope, bindings);
		}
		bindings.set(name, binding);
	};

	walk(program, [], (node, scopeStack) => {
		const scope = scopeStack[scopeStack.length - 1];
		if (FUNCTION_TYPES.has(node.type)) {
			if (node.type === "FunctionDeclaration" && node.id) {
				declare(scopeStack[scopeStack.length - 2] ?? scope, node.id.name, {
					kind: "other",
				});
			}
			for (const param of node.params) {
				for (const name of patternNames(param)) {
					declare(
						scope,
						name,
						name === "t"
							? { kind: "translation", namespaces: undefined }
							: { kind: "other" },
					);
				}
			}
			return;
		}
		if (node.type === "VariableDeclarator") {
			const init = node.init;
			const isUseTranslation =
				init?.type === "CallExpression" &&
				init.callee.type === "Identifier" &&
				useTranslationNames.has(init.callee.name) &&
				node.id.type === "ObjectPattern";
			if (isUseTranslation) {
				const namespaces = namespacesOf(init.arguments);
				for (const property of node.id.properties) {
					if (property.type !== "Property") continue;
					const keyName = property.key.name ?? property.key.value;
					for (const name of patternNames(property.value)) {
						declare(
							scope,
							name,
							keyName === "t"
								? { kind: "translation", namespaces }
								: { kind: "other" },
						);
					}
				}
				return;
			}
			for (const name of patternNames(node.id)) {
				declare(scope, name, { kind: "other" });
			}
			return;
		}
		if (node.type === "CatchClause" && node.param) {
			for (const name of patternNames(node.param)) {
				declare(scope, name, { kind: "other" });
			}
			return;
		}
		if (
			(node.type === "ClassDeclaration" ||
				node.type === "ImportSpecifier" ||
				node.type === "ImportDefaultSpecifier" ||
				node.type === "ImportNamespaceSpecifier") &&
			(node.id ?? node.local)
		) {
			declare(scope, (node.id ?? node.local).name, { kind: "other" });
		}
	});

	return scopes;
}

function namespacesOf(callArguments: AnyNode[]): string[] | undefined {
	if (callArguments.length > 1) return undefined;
	const [namespaces] = callArguments;
	if (!namespaces) return [DEFAULT_NAMESPACE];
	if (namespaces.type === "Literal" && typeof namespaces.value === "string") {
		return [namespaces.value];
	}
	if (
		namespaces.type === "ArrayExpression" &&
		namespaces.elements.every(
			(element: AnyNode) =>
				element?.type === "Literal" && typeof element.value === "string",
		)
	) {
		return namespaces.elements.map((element: AnyNode) => element.value);
	}

	return undefined;
}

function patternNames(pattern: AnyNode): string[] {
	if (!pattern) return [];
	switch (pattern.type) {
		case "Identifier":
			return [pattern.name];
		case "ObjectPattern":
			return pattern.properties.flatMap((property: AnyNode) =>
				property.type === "RestElement"
					? patternNames(property.argument)
					: patternNames(property.value),
			);
		case "ArrayPattern":
			return pattern.elements.flatMap((element: AnyNode) =>
				patternNames(element),
			);
		case "RestElement":
			return patternNames(pattern.argument);
		case "AssignmentPattern":
			return patternNames(pattern.left);
		case "TSParameterProperty":
			return patternNames(pattern.parameter);
		default:
			return [];
	}
}

function walk(
	node: AnyNode,
	scopeStack: AnyNode[],
	visit: (node: AnyNode, scopeStack: AnyNode[]) => void,
) {
	if (!node || typeof node.type !== "string") return;

	const isScope = SCOPE_TYPES.has(node.type);
	if (isScope) scopeStack.push(node);
	visit(node, scopeStack);
	for (const key of visitorKeys[node.type as keyof typeof visitorKeys] ?? []) {
		const child = node[key];
		if (Array.isArray(child)) {
			for (const item of child) walk(item, scopeStack, visit);
		} else {
			walk(child, scopeStack, visit);
		}
	}
	if (isScope) scopeStack.pop();
}

function walkScoped(
	program: AnyNode,
	scopes: Map<AnyNode, Map<string, Binding>>,
	visit: (
		node: AnyNode,
		resolve: (name: string) => Binding | undefined,
	) => void,
) {
	walk(program, [], (node, scopeStack) => {
		visit(node, (name) => {
			for (let index = scopeStack.length - 1; index >= 0; index--) {
				const binding = scopes.get(scopeStack[index])?.get(name);
				if (binding) return binding;
			}
			return undefined;
		});
	});
}

/**
 * The `ns:key` literals of a `"use server"` module and the server modules it imports: the
 * keys they return for the client to translate (form errors, toasts). The client gets the module itself as
 * a stub without them, so the stub adds their texts to the catalog.
 */
function serverModuleKeys(serverFunctionsFile: string) {
	const source = fs.readFileSync(serverFunctionsFile, "utf8");
	const keys = new Set(serverKeysIn(source));
	for (const [, specifier] of source.matchAll(/from\s+"([^"]+)"/g)) {
		const base = specifier.startsWith("~/")
			? path.join(APP_DIR, specifier.slice(2))
			: path.resolve(path.dirname(serverFunctionsFile), specifier);
		const file = [".ts", ".tsx", ""]
			.map((extension) => `${base}${extension}`)
			.find(
				(candidate) =>
					fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
			);
		if (!file) continue;

		for (const key of serverKeysIn(fs.readFileSync(file, "utf8"))) {
			keys.add(key);
		}
	}

	return [...keys].sort(compareStrings);
}

function serverKeysIn(source: string) {
	return [...source.matchAll(/["'`]([\w-]+:[\w.-]+)["'`]/g)].map(
		([, key]) => key,
	);
}

function templatePattern(quasis: string[]) {
	return new RegExp(
		`^${quasis.map(escapeRegExp).join(".+?")}(?:_(?:zero|one|two|few|many|other))?$`,
	);
}

/**
 * Catalog entries a module's code could ask for at runtime: keys written as string literals or template
 * literals outside of compiled `t` calls. A key built at runtime comes from code that is loaded, so every
 * module adds its own entries when it runs.
 */
function harvest(
	literals: Set<string>,
	templates: Map<string, string[]>,
	keyIndex: Map<string, string[]>,
) {
	const entries = new Set<string>();
	const addKey = (namespace: string, key: string) => {
		for (const candidate of [key, ...pluralKeys(key)]) {
			if (keyIndex.get(candidate)?.includes(namespace)) {
				entries.add(`${namespace}:${candidate}`);
			}
		}
	};

	for (const literal of literals) {
		const separator = literal.indexOf(":");
		if (separator > -1) {
			addKey(literal.slice(0, separator), literal.slice(separator + 1));
			continue;
		}
		for (const namespace of keyIndex.get(literal) ?? [])
			addKey(namespace, literal);
	}

	for (const quasis of templates.values()) {
		const separator = quasis[0].indexOf(":");
		const namespacePrefix =
			separator > -1 ? quasis[0].slice(0, separator) : null;
		const keyQuasis = namespacePrefix
			? [quasis[0].slice(separator + 1), ...quasis.slice(1)]
			: quasis;
		if (keyQuasis.length < 2) continue;
		// a short start would match keys all over the catalog, unless the namespace narrows it down
		if (keyQuasis[0].length < (namespacePrefix ? 1 : 3)) continue;
		if (namespacePrefix && !keyIndex.has(`\u0000${namespacePrefix}`)) continue;

		const pattern = templatePattern(keyQuasis);
		const namespaces = namespacePrefix
			? [namespacePrefix]
			: [...keyIndex.keys()]
					.filter((key) => key.startsWith("\u0000"))
					.map((key) => key.slice(1));
		for (const namespace of namespaces) {
			for (const key of keyIndex.get(`\u0000${namespace}`) ?? []) {
				if (pattern.test(key)) entries.add(`${namespace}:${key}`);
			}
		}
	}

	return [...entries].sort(compareStrings);
}

function pluralKeys(key: string) {
	return ["zero", "one", "two", "few", "many", "other"].map(
		(suffix) => `${key}_${suffix}`,
	);
}

/** Keys of the site namespaces in any language: `key` → its namespaces, and `\0namespace` → its keys. */
function siteKeyIndex(
	resources: Catalogs.LocaleResources,
	siteNamespaces: string[],
) {
	const index = new Map<string, string[]>();
	for (const namespace of siteNamespaces) {
		const keys = new Set<string>();
		for (const languageResources of Object.values(resources)) {
			for (const key of Object.keys(languageResources[namespace] ?? {})) {
				keys.add(key);
			}
		}
		index.set(`\u0000${namespace}`, [...keys]);
		for (const key of keys) {
			const namespaces = index.get(key) ?? [];
			namespaces.push(namespace);
			index.set(key, namespaces);
		}
	}

	return index;
}

/** The chunks with translations, plus every chunk importing one of them (it needs the language's copy too). */
function localizedChunkSet(chunks: Rollup.OutputChunk[]) {
	const localized = new Set(
		chunks
			.filter((chunk) => PLACEHOLDER_LEFTOVER.test(chunk.code))
			.map((chunk) => chunk.fileName),
	);

	let changed = true;
	while (changed) {
		changed = false;
		for (const chunk of chunks) {
			if (localized.has(chunk.fileName)) continue;
			if (
				[...chunk.imports, ...chunk.dynamicImports].some((imported) =>
					localized.has(imported),
				)
			) {
				localized.add(chunk.fileName);
				changed = true;
			}
		}
	}

	return localized;
}

function fillPlaceholders(code: string, valueFor: (id: string) => string) {
	return code.replace(PLACEHOLDER, (_match, id: string) =>
		JSON.stringify(valueFor(id)),
	);
}

/** A language's copy imports the other translated copies next to it and the shared chunks one folder up. */
function pointAtLanguageCopies(
	code: string,
	language: string,
	localized: Set<string>,
) {
	return code
		.replace(
			/(["'`])\.\/([^"'`/]+\.js)\1/g,
			(match, quote: string, file: string) =>
				localized.has(`assets/${file}`) ? match : `${quote}../${file}${quote}`,
		)
		.replace(
			/(["'`])assets\/([^"'`/]+\.js)\1/g,
			(match, quote: string, file: string) =>
				localized.has(`assets/${file}`)
					? `${quote}assets/${language}/${file}${quote}`
					: match,
		);
}

function gameModuleAssets(resources: Catalogs.LocaleResources) {
	const assets: Record<
		string,
		Record<string, { fileName: string; source: string }>
	> = {};
	for (const { code } of gameLanguages) {
		assets[code] = {};
		for (const namespace of GAME_NAMESPACES) {
			const messages = Catalogs.gameNamespaceMessages(
				resources,
				chainOf(code),
				namespace,
			);
			const source = `export default JSON.parse(${JSON.stringify(JSON.stringify(messages))});\n`;
			assets[code][namespace] = {
				fileName: `assets/i18n/${namespace}-${code}-${shortHash(source)}.js`,
				source,
			};
		}
	}

	return assets;
}

function readLocales(): Catalogs.LocaleResources {
	const resources: Catalogs.LocaleResources = {};
	for (const language of fs.readdirSync(LOCALES_DIR)) {
		const directory = path.join(LOCALES_DIR, language);
		if (!fs.statSync(directory).isDirectory()) continue;
		resources[language] = {};
		for (const file of fs.readdirSync(directory)) {
			if (!file.endsWith(".json")) continue;
			resources[language][file.replace(/\.json$/, "")] = JSON.parse(
				fs.readFileSync(path.join(directory, file), "utf8"),
			);
		}
	}

	return resources;
}

function chainOf(language: string) {
	return languageChain(language as GameLanguageCode);
}

/** Hex, as it is a part of {@link PLACEHOLDER} identifiers. */
function shortHash(value: string) {
	return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

function escapeRegExp(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compareStrings(a: string, b: string) {
	return a < b ? -1 : a > b ? 1 : 0;
}
