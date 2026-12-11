import path from "node:path";
import solid from "@solidjs/vite-plugin";
import { defineConfig, type HotPayload, loadEnv, type Plugin } from "vite";
import {
	cssModulesLayer,
	hoverOnlyOnHoverDevices,
} from "./vite-css-plugins.ts";
import { compiledTranslations } from "./vite-i18n-plugin.ts";

/** Twin files (`X.solid.tsx` next to `X.tsx`) win over their React original in this build. */
const TWIN_EXTENSIONS = [
	".solid.tsx",
	".solid.ts",
	".mjs",
	".js",
	".mts",
	".ts",
	".jsx",
	".tsx",
	".json",
];

export default defineConfig((config) => {
	const env = loadEnv(config.mode, process.cwd(), "");
	const isBuild = config.command === "build";

	return {
		// apart from the React build's, which re-optimizing one would invalidate
		cacheDir: env.VITE_CACHE_DIR || "node_modules/.vite-solid",
		server: {
			port: Number(env.SOLID_PORT) || 5174,
			watch: {
				ignored: [
					"**/docs/**",
					"**/parity-output*/**",
					"**/*.tmp.*",
					"**/*.tmp/**",
					"**/test-results/**",
				],
			},
		},
		plugins: [
			settleServerReloadsBetweenRequests(),
			reloadOnDocumentShellUpdate(),
			reloadOnTwinAdded(),
			cacheFontsInDev(),
			keepSetupFiles(),
			cssModulesLayer(),
			serverFileBoundary(),
			compiledTranslations(),
			solid({
				ssr: true,
				env: false,
				start: {
					app: "./app/App.solid.tsx",
					document: "./app/Document.solid.tsx",
					middleware: "./app/middleware.server.solid.ts",
					serverSetup: "./app/server-setup.server.solid.ts",
					clientSetup: "./app/client-setup.solid.ts",
					serverRenderSetup: "./app/server-render-setup.server.solid.tsx",
					renderMode: "async",
					nodeServer: { precompress: true },
					productionErrorBoundary: false,
				},
				serverFunctions: {
					filter: { include: ["app/**/*.ts", "app/**/*.tsx"] },
					serverSetup: "./app/glue/server-functions-setup.server.solid.ts",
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
		resolve: {
			extensions: TWIN_EXTENSIONS,
			alias: [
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
				// not `tsconfigPaths`, which takes `.solid` of `X.solid` for an extension and skips `extensions`
				{ find: /^~\//, replacement: `${path.resolve("app")}/` },
			],
		},
	};
});

/** Modules rendering the `<html>` element, which a hot update can't re-render (it re-hydrates a live document). */
const DOCUMENT_SHELL_FILES = ["/app/App.solid.tsx"];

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
		},
	};
}

/**
 * Imports already resolved to a React original keep pointing at it when its twin is created (the server
 * rendered the old module while the client got the new one): adding or removing a twin re-transforms
 * every module, so imports resolve again, and reloads the server program and the pages.
 */
function reloadOnTwinAdded(): Plugin {
	return {
		name: "reload-on-twin-added",
		apply: "serve",
		configureServer(server) {
			const reload = (file: string) => {
				if (!/\.solid\.tsx?$/.test(file) || /\.test\.solid\./.test(file)) {
					return;
				}

				for (const environment of Object.values(server.environments)) {
					environment.moduleGraph.invalidateAll();
					environment.hot.send({ type: "full-reload" });
				}
			};
			server.watcher.on("add", reload);
			server.watcher.on("unlink", reload);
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
	"/app/client-setup.solid.ts",
	"/app/server-setup.server.solid.ts",
];

/**
 * The generated entries import `clientSetup` and `serverSetup` for their side effects only, which
 * `"sideEffects": false` in package.json would let the bundler drop.
 */
function keepSetupFiles(): Plugin {
	return {
		name: "keep-setup-files",
		apply: "build",
		transform(code, id) {
			if (!SIDE_EFFECT_ONLY_SETUP_FILES.some((file) => id.endsWith(file))) {
				return null;
			}

			return { code, moduleSideEffects: true };
		},
	};
}

/** Fails when a `*.server.*` module is pulled into the client graph, which React Router's plugin enforced before. */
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
			if (!/\.server(\.solid)?(\.tsx?)?$/.test(source)) return null;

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
	return importer.endsWith(".remote.ts");
}
