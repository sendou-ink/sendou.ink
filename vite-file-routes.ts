/**
 * File based routing over the feature folders: `filesystem-routing` with its flat file names
 * (`to.$id.teams_.$tid.tsx`), scanning `app/features/<feature>/routes/` instead of one routes folder. The manifest is
 * `virtual:file-routes`, which `app/modules/page-routes/file-routes.ts` and the route middleware read.
 *
 * Next to the exports the package knows (`default`, `route`, `GET`, `POST`…) a route file can export `ErrorBoundary`
 * (pages) and `middleware`, which only the server's manifest carries.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
	analyzeModule,
	FlatFileSystemRouter,
	flatRoutePathFromFile,
	getExportName,
	HTTP_METHODS,
	type RouteManifestEntry,
} from "filesystem-routing";
import { fileRoutes, treeShake } from "filesystem-routing/vite";
import type { Plugin } from "vite";

const EXTENSIONS = ["ts", "tsx"];
/** `dev.requests.ts` and `lobbies_.weapon-roll-test.dev.tsx`, left out of production builds. */
const DEV_ONLY_FILE_REGEX = /^dev\.|\.dev$/;
const MANIFEST_ID_REGEX = /virtual:file-routes$/;
const DUPLICATE_LOADER_REGEX = /"build":\(\) => import\('[^']*'\),/g;
const ROUTE_EXPORT_ID_REGEX = /[?&]pick=route(?:&|$)/;
const TYPE_ONLY_IMPORT_REGEX =
	/^import\s*\{(?:\s*type\s+[\w$]+(?:\s+as\s+[\w$]+)?\s*,?)+\s*\}\s*from\s*["'][^"']+["'];?/gm;

/** Goes before the Solid plugin: exports are picked from the source, compiled JSX would keep every import. */
export function featureFileRoutes({ devRoutes }: { devRoutes: boolean }) {
	return [
		fileRoutes({
			router: new FeatureFileRouter({ devRoutes, isServer: true }),
			routers: {
				client: new FeatureFileRouter({ devRoutes, isServer: false }),
			},
		}),
		dropTypeOnlyImports(),
		dropDuplicateLoaders(),
		keepUnchangedRouteExports(),
	];
}

export class FeatureFileRouter extends FlatFileSystemRouter {
	private readonly devRoutes: boolean;
	private readonly isServer: boolean;

	constructor(options: { devRoutes: boolean; isServer: boolean }) {
		super({
			dir: path.join(import.meta.dirname, "app/features"),
			extensions: EXTENSIONS,
			httpMethods: true,
		});
		this.devRoutes = options.devRoutes;
		this.isServer = options.isServer;
	}

	override glob() {
		return `${this.config.dir}/*/routes/*.{${EXTENSIONS.join(",")}}`;
	}

	override toPath(src: string) {
		const name = path.basename(src, path.extname(src));
		if (name.endsWith(".test")) return undefined;
		if (!this.devRoutes && DEV_ONLY_FILE_REGEX.test(name)) return undefined;

		return flatRoutePathFromFile(`/${name.replace(/\.dev$/, "")}`);
	}

	override toRoute(src: string): RouteManifestEntry | undefined {
		const route = super.toRoute(src);
		if (!route) return undefined;

		const exportNames = analyzeModule(src).map(getExportName);
		const middleware = exportNames.filter((name) => name === "middleware");

		if (!route.page) {
			// one ref for all of them, each would be an instance of the module with its own state
			const pick = [
				...HTTP_METHODS.filter((method) => exportNames.includes(method)),
				...middleware,
			];

			return {
				path: route.path,
				page: false,
				$handlers: this.isServer ? { src, pick } : undefined,
			};
		}

		return {
			path: route.path,
			page: true,
			hasErrorBoundary: exportNames.includes("ErrorBoundary") || undefined,
			$component: {
				src,
				pick: route.$component!.pick.filter((name) => name !== "middleware"),
			},
			$$route: route.$$route,
			$middleware:
				this.isServer && middleware.length > 0
					? { src, pick: middleware }
					: undefined,
		};
	}
}

/**
 * Picking a route file's exports leaves `import { type Group } from "./GroupCard"` of an import whose values went
 * unused, which compiles to `import "./GroupCard"`: the route table would bring the component to every page.
 */
function dropTypeOnlyImports(): Plugin {
	return {
		name: "drop-type-only-imports-of-picked-routes",
		enforce: "pre",
		transform: {
			filter: { id: /[?&]pick=/ },
			handler: (code) => ({
				// blank lines in their place keep the source map right
				code: code.replace(TYPE_ONLY_IMPORT_REGEX, (match) =>
					match.replace(/[^\n]/g, ""),
				),
				map: null,
			}),
		},
	};
}

/** In a build the manifest gives every page its loader twice, as `import` and as `build`, which nothing reads. */
function dropDuplicateLoaders(): Plugin {
	return {
		name: "drop-duplicate-route-loaders",
		apply: "build",
		applyToEnvironment: (environment) => environment.name === "client",
		transform: {
			filter: { id: MANIFEST_ID_REGEX },
			handler(code) {
				const withoutDuplicates = code.replace(DUPLICATE_LOADER_REGEX, "");
				if (withoutDuplicates === code) {
					this.error("Found no duplicate loaders in the route manifest");
				}

				return { code: withoutDuplicates, map: null };
			},
		},
	};
}

/**
 * The route table imports the `route` export of every page, so a change to it reloads the document. An edit elsewhere
 * in the file (the page component) leaves the export as it was and is only a hot update of the page.
 */
function keepUnchangedRouteExports(): Plugin {
	const servedCode = new Map<string, string>();
	const pickExports = treeShake().transform as unknown as (
		code: string,
		id: string,
	) => Promise<{ code: string } | undefined>;
	const pickedCode = async (source: string, id: string) =>
		(await pickExports(source, id))?.code.replace(/\s+/g, " ") ?? "";

	return {
		name: "keep-unchanged-route-exports",
		apply: "serve",
		enforce: "pre",
		applyToEnvironment: (environment) => environment.name === "client",
		load: {
			filter: { id: ROUTE_EXPORT_ID_REGEX },
			async handler(id) {
				const source = await fs.readFile(id.split("?")[0], "utf8");
				servedCode.set(id, await pickedCode(source, id));
				return undefined;
			},
		},
		async hotUpdate({ modules, read }) {
			if (!modules.some(isRouteExport)) return;

			const source = await read();
			const changed: typeof modules = [];
			for (const module of modules) {
				const isUnchanged =
					isRouteExport(module) &&
					servedCode.get(module.id!) === (await pickedCode(source, module.id!));
				if (!isUnchanged) changed.push(module);
			}

			return changed;
		},
	};
}

function isRouteExport(module: { id: string | null }) {
	return ROUTE_EXPORT_ID_REGEX.test(module.id ?? "");
}
