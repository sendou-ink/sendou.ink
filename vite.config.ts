import fs from "node:fs";
import path from "node:path";
import solid from "@solidjs/vite-plugin";
import {
	defineConfig,
	type HotPayload,
	loadEnv,
	type Plugin,
	type Rolldown,
} from "vite";
import {
	cssModulesLayer,
	hoverOnlyOnHoverDevices,
} from "./vite-css-plugins.ts";
import { featureFileRoutes } from "./vite-file-routes.ts";
import { compiledTranslations } from "./vite-i18n-plugin.ts";
import { temporalPolyfill } from "./vite-temporal-polyfill-plugin.ts";

export default defineConfig((config) => {
	const env = loadEnv(config.mode, process.cwd(), "");
	const isBuild = config.command === "build";

	return {
		// a second dev server next to the default one needs its own, they invalidate each other's optimized deps
		cacheDir: env.VITE_CACHE_DIR || undefined,
		server: {
			port: Number(env.PORT) || 5173,
			watch: {
				ignored: [
					"**/docs/**",
					"**/*.tmp.*",
					"**/*.tmp/**",
					"**/test-results/**",
					"**/scripts/**",
				],
			},
		},
		plugins: [
			settleServerReloadsBetweenRequests(),
			requestFrontPageOnStart(),
			reloadOnDocumentShellUpdate(),
			cacheFontsInDev(),
			keepSetupFiles(),
			cssModulesLayer(),
			serverFileBoundary(),
			eagerlyCompileSharedChunks(),
			noTopLevelAwaitInImportedChunks(),
			compiledTranslations(),
			temporalPolyfill(),
			featureFileRoutes({ devRoutes: !isBuild }),
			solid({
				ssr: true,
				env: false,
				// Solid's development builds in a build too, for `pnpm run test:e2e:diagnostics`
				dev: env.E2E_DIAGNOSTICS === "true" ? true : undefined,
				start: {
					app: "./app/App.tsx",
					document: "./app/Document.tsx",
					middleware: "./app/middleware.server.ts",
					serverSetup: "./app/server-setup.server.ts",
					clientSetup: "./app/client-setup.ts",
					serverRenderSetup: "./app/server-render-setup.server.tsx",
					renderMode: "async",
					nodeServer: { precompress: true },
					productionErrorBoundary: false,
				},
				serverFunctions: {
					filter: { include: ["app/**/*.ts", "app/**/*.tsx"] },
					serverSetup:
						"./app/modules/server-functions/server-functions-setup.server.ts",
				},
			}),
		],
		css: {
			postcss: {
				plugins: [hoverOnlyOnHoverDevices()],
			},
		},
		define: {
			__GIT_COMMIT__: JSON.stringify(process.env.RENDER_GIT_COMMIT ?? ""),
		},
		build: {
			target: "esnext",
			assetsInlineLimit: (filePath: string) => {
				if (/\/locales\/[^/]+\/[^/]+\.json$/.test(filePath)) return false;

				return undefined;
			},
		},
		environments: {
			client: {
				build: {
					rolldownOptions: {
						output: {
							codeSplitting: {
								groups: [
									{
										name: "solid",
										test: (id) =>
											SOLID_PACKAGE_REGEX.test(id) &&
											!id.endsWith(ARGUMENT_ENCODER),
										priority: 1,
									},
									{ name: startupChunkName() },
								],
							},
						},
					},
				},
			},
		},
		resolve: {
			alias: [
				// keeps every dev tools module out of production builds, the stub's hooks are `null`
				...(isBuild
					? [
							{
								find: /^~\/features\/dev-tools\/dev-tools-server-hooks\.server$/,
								replacement: path.resolve(
									"app/features/dev-tools/dev-tools-server-hooks.stub.ts",
								),
							},
						]
					: []),
				{ find: /^~\//, replacement: `${path.resolve("app")}/` },
			],
		},
		optimizeDeps: {
			entries: ["app/features/*/routes/*.tsx", "!**/*.test.tsx"],
		},
	};
});

const SOLID_PACKAGE_REGEX = /[\\/]node_modules[\\/](@solidjs|solid-js)[\\/]/;
/** Left a chunk of its own, loaded by the first server function call with arguments that are more than plain JSON. */
const ARGUMENT_ENCODER = "/@solidjs/web/serialization/dist/serialization.js";

const CLIENT_ENTRY = "virtual:solid-ssr-entry-client.tsx";

/**
 * One chunk of the app code every page starts with. The Solid plugin emits each lazy module as an entry of its own,
 * so the bundler can't tell what is always loaded and splits it into a chunk per set of pages sharing it (283 files).
 * The packages it uses come along as its dependencies.
 */
function startupChunkName(): Rolldown.CodeSplittingNameFunction {
	let startupModules: Set<string> | undefined;

	return (id, ctx) => {
		startupModules ??= staticImportsOf(CLIENT_ENTRY, ctx);

		// with the entry in it the chunk would be the entry's file
		return startupModules.has(id) &&
			id !== CLIENT_ENTRY &&
			!id.includes("/node_modules/")
			? "startup"
			: null;
	};
}

function staticImportsOf(entry: string, ctx: Rolldown.ChunkingContext) {
	// renamed by an update of the Solid plugin: every page would quietly load hundreds of files again
	if (!ctx.getModuleInfo(entry)) {
		throw new Error(`No client entry "${entry}" to build the startup chunk of`);
	}

	const visited = new Set<string>();
	const stack = [entry];
	for (let id = stack.pop(); id; id = stack.pop()) {
		if (visited.has(id)) continue;
		visited.add(id);
		stack.push(...(ctx.getModuleInfo(id)?.importedIds ?? []));
	}

	return visited;
}

const COMPILE_HINT = "//# allFunctionsCalledOnLoad\n";

/**
 * Marks the chunks every page loads (the static import graph of the client entries) with V8's explicit
 * compile hint, so Chromium compiles them on a background thread while streaming instead of lazily on the
 * main thread during hydration. Route chunks are left out: only a fraction of their functions run on load
 * and eager compiling costs memory. See https://v8.dev/blog/explicit-compile-hints
 */
function eagerlyCompileSharedChunks(): Plugin {
	return {
		name: "eagerly-compile-shared-chunks",
		apply: "build",
		applyToEnvironment(environment) {
			return environment.config.consumer === "client";
		},
		writeBundle: {
			// before the Solid plugin precompresses the written files
			order: "pre",
			// on the written files: Vite prepends its preload helper to chunks after `generateBundle`
			// and the hint only counts on the first line
			handler(options, bundle) {
				const chunks = Object.values(bundle).filter(
					(output) => output.type === "chunk",
				);
				const chunksByFileName = new Map(
					chunks.map((chunk) => [chunk.fileName, chunk]),
				);

				const visited = new Set<string>();
				const stack = chunks
					.filter((chunk) => chunk.isEntry)
					.map((chunk) => chunk.fileName);
				for (let fileName = stack.pop(); fileName; fileName = stack.pop()) {
					const chunk = chunksByFileName.get(fileName);
					if (!chunk || visited.has(fileName)) continue;

					visited.add(fileName);
					const filePath = path.join(options.dir ?? "", fileName);
					fs.writeFileSync(
						filePath,
						COMPILE_HINT + fs.readFileSync(filePath, "utf8"),
					);
					stack.push(...chunk.imports);
				}
			},
		},
	};
}

/**
 * Fails when a chunk other chunks import has a top-level `await`. Safari (up to 26.4 at least, 27.2 is fine) resolves
 * the second of two simultaneous `import()`s of a module waiting for one before the module has run, leaving its
 * `const`s `undefined`.
 * The same goes for every module importing it, so one in a shared chunk breaks pages at random.
 */
function noTopLevelAwaitInImportedChunks(): Plugin {
	return {
		name: "no-top-level-await-in-imported-chunks",
		apply: "build",
		applyToEnvironment(environment) {
			return environment.config.consumer === "client";
		},
		generateBundle(_options, bundle) {
			const chunks = Object.values(bundle).filter(
				(output) => output.type === "chunk",
			);
			const importedFileNames = new Set(
				chunks.flatMap((chunk) => [...chunk.imports, ...chunk.dynamicImports]),
			);

			for (const chunk of chunks) {
				if (
					importedFileNames.has(chunk.fileName) &&
					chunk.code.includes("await") &&
					hasTopLevelAwait(this.parse(chunk.code))
				) {
					this.error(
						`Top-level await in ${chunk.fileName}, which other chunks import (modules: ${chunk.moduleIds.join(", ")})`,
					);
				}
			}
		},
	};
}

function hasTopLevelAwait(node: unknown): boolean {
	if (Array.isArray(node)) return node.some(hasTopLevelAwait);
	if (typeof node !== "object" || node === null) return false;

	const { type, await: isAwaiting } = node as {
		type?: string;
		await?: boolean;
	};
	if (type === "AwaitExpression") return true;
	if (type === "ForOfStatement" && isAwaiting) return true;
	if (type?.includes("Function")) return false;

	return Object.values(node).some(hasTopLevelAwait);
}

/** Modules rendering the `<html>` element, which a hot update can't re-render (it re-hydrates a live document). */
const DOCUMENT_SHELL_FILES = ["/app/App.tsx"];

/**
 * The Solid plugin declines hot updates for the generated `Document` only, but the app's root layout
 * renders the html shell: an update reaching it reloads the page instead (it halted the page before).
 */
function reloadOnDocumentShellUpdate(): Plugin {
	return {
		name: "reload-on-document-shell-update",
		apply: "serve",
		hotUpdate({ modules }) {
			if (this.environment.config.consumer !== "client") return;

			const seen = new Set<(typeof modules)[number]>();
			const queue = [...modules];
			while (queue.length > 0) {
				const module = queue.pop()!;
				if (seen.has(module)) continue;
				seen.add(module);

				if (DOCUMENT_SHELL_FILES.some((file) => module.file?.endsWith(file))) {
					this.environment.hot.send({ type: "full-reload" });
					return [];
				}
				if (module.isSelfAccepting) continue;

				queue.push(...module.importers);
			}

			return undefined;
		},
	};
}

/** How long a server module update waits for running requests, which a stream never finishes. */
const MAX_UPDATE_HOLD_MS = 3000;

/**
 * A file change re-evaluates the server modules, the Solid packages among them, under requests still
 * rendering, which then mix two Solid instances ("Context can only be accessed under a reactive root"),
 * and concurrent requests evaluating the fresh modules read circular imports half evaluated ("Cannot
 * access '__vite_ssr_import_N__' before initialization"). An update waits for the running requests,
 * new ones wait for it, and the first request after it (or after the start) evaluates the modules alone.
 */
function settleServerReloadsBetweenRequests(): Plugin {
	return {
		name: "settle-server-reloads-between-requests",
		apply: "serve",
		configureServer(server) {
			const hot = server.environments.ssr.hot;
			const send = hot.send.bind(hot) as (payload: HotPayload) => void;
			const heldPayloads: HotPayload[] = [];
			let runningRequests = 0;
			let holdTimeout: ReturnType<typeof setTimeout> | undefined;
			let gate: Promise<void> | null = null;
			let openGate = () => {};
			let needsWarmUp = true;

			const closeGate = () => {
				if (gate) return;
				const { promise, resolve } = Promise.withResolvers<void>();
				gate = promise;
				openGate = () => {
					gate = null;
					resolve();
				};
			};

			const deliverHeld = () => {
				clearTimeout(holdTimeout);
				holdTimeout = undefined;
				const payloads = heldPayloads.splice(0);
				for (const payload of payloads) send(payload);
				if (!payloads.some(reevaluatesModules)) {
					openGate();
					return;
				}
				needsWarmUp = true;
				// the module runner clears its modules a few microtasks after the payload arrives
				setImmediate(openGate);
			};

			hot.send = ((...args: [HotPayload] | [string, unknown]) => {
				const payload: HotPayload =
					typeof args[0] === "string"
						? { type: "custom", event: args[0], data: args[1] }
						: args[0];
				if (heldPayloads.length === 0 && !reevaluatesModules(payload)) {
					send(payload);
					return;
				}
				heldPayloads.push(payload);
				closeGate();
				if (runningRequests === 0) {
					deliverHeld();
				} else {
					holdTimeout ??= setTimeout(deliverHeld, MAX_UPDATE_HOLD_MS);
				}
			}) as typeof hot.send;

			const admit = async () => {
				while (gate) await gate;
				runningRequests++;
				if (needsWarmUp) {
					needsWarmUp = false;
					closeGate();
					return true;
				}
				return false;
			};

			return () => {
				server.middlewares.use((_req, res, next) => {
					void admit().then((isWarmUp) => {
						res.once("close", () => {
							runningRequests--;
							if (heldPayloads.length > 0) {
								if (runningRequests === 0) deliverHeld();
							} else if (isWarmUp) {
								openGate();
							}
						});
						next();
					});
				});
			};
		},
	};
}

/** Has the server modules compiled while the browser is still being opened, the first page would wait seconds for them. */
function requestFrontPageOnStart(): Plugin {
	return {
		name: "request-front-page-on-start",
		apply: "serve",
		configureServer(server) {
			server.httpServer?.once("listening", () => {
				const address = server.httpServer?.address();
				if (!address || typeof address === "string") return;

				fetch(`http://localhost:${address.port}/`).catch(() => {});
			});
		},
	};
}

function reevaluatesModules(payload: HotPayload) {
	return payload.type === "full-reload" || payload.type === "update";
}

function cacheFontsInDev(): Plugin {
	return {
		name: "cache-fonts-in-dev",
		apply: "serve",
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (req.url?.includes("/fonts/") && req.url.includes(".woff2")) {
					res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
				}
				next();
			});
		},
	};
}

const SIDE_EFFECT_ONLY_SETUP_FILES = [
	"/app/client-setup.ts",
	"/app/server-setup.server.ts",
	"/app/modules/server-functions/server-functions-setup.server.ts",
];

/** What the server functions plugin turns a `"use server"` module into, which runs before this sees it. */
const SERVER_FUNCTION_MODULE = /\b(?:create|register)ServerReference\b/;

/**
 * The generated entries import `clientSetup` and `serverSetup` for their side effects only, which
 * `"sideEffects": false` in package.json would let the bundler drop. The same goes for the server
 * function manifest, which imports every `"use server"` module so its functions are registered when
 * the server starts: dropped, a mutation called before any page importing it was rendered on the
 * server answers with a 404.
 */
function keepSetupFiles(): Plugin {
	return {
		name: "keep-setup-files",
		apply: "build",
		transform(code, id) {
			const isSetupFile = SIDE_EFFECT_ONLY_SETUP_FILES.some((file) =>
				id.endsWith(file),
			);
			const isServerFunctionModule =
				this.environment.config.consumer === "server" &&
				id.includes("/app/") &&
				SERVER_FUNCTION_MODULE.test(code);
			if (!isSetupFile && !isServerFunctionModule) return null;

			return { code, moduleSideEffects: true };
		},
	};
}

/** Fails when a `*.server.*` module is pulled into the client graph. */
function serverFileBoundary(): Plugin {
	return {
		name: "server-file-boundary",
		enforce: "pre",
		apply: "build",
		applyToEnvironment(environment) {
			return environment.config.consumer === "client";
		},
		async resolveId(source, importer, options) {
			if (!importer || importer.includes("node_modules")) return null;
			if (!/\.server(\.tsx?)?$/.test(source)) return null;

			const resolved = await this.resolve(source, importer, {
				...options,
				skipSelf: true,
			});
			if (!resolved) return null;
			if (isAllowedServerImporter(importer)) return null;

			this.error(
				`Server-only module "${source}" imported from client code "${path.relative(process.cwd(), importer)}"`,
			);
		},
	};
}

function isAllowedServerImporter(importer: string) {
	// "use server" modules are rewritten to RPC stubs by the Solid plugin before bundling
	return /\/app\/features\/[^/]+\/api\/[^/]+\.ts$/.test(importer);
}
