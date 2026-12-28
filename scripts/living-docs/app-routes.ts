import fs from "node:fs";
import path from "node:path";
import {
	buildRouteTree,
	type ModuleRef,
	type RouteManifestEntry,
	type RouteTreeEntry,
} from "filesystem-routing";
import { patternBelow } from "../../app/utils/route-patterns.ts";
import { FeatureFileRouter } from "../../vite-file-routes.ts";
import { createCache, type ParsedFile, parseFile, ROOT, walk } from "./ast.ts";
import type { DeclarationRef } from "./data-access.ts";
import { resolveImport } from "./source-index.ts";

const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];
/** Files declaring the server functions pages call. */
const SERVER_FUNCTIONS_FILE_REGEX = /^app\/features\/[^/]+\/api\/[^/]+\.ts$/;

export interface AppRoute {
	/** Full path pattern, e.g. `/scrims/:id`. */
	path: string;
	/** The route module: a page's component, a resource route's module of handlers. */
	file: string;
	isIndex: boolean;
	/** Wraps its child routes without a path segment of its own. */
	isLayout: boolean;
	/** Renders a page (as opposed to a resource route, only data or a file). */
	hasComponent: boolean;
	/** What reads the route's data: a page's queries, a resource route's `GET`. */
	reads: DeclarationRef[];
	/** What handles its writes: a page's mutations, a resource route's `POST`, `PUT`, `PATCH` and `DELETE`. */
	writes: DeclarationRef[];
	/** Routes rendered around this one, outermost first. */
	parents: AppRoute[];
}

/** Every page and resource route of the route files, dev only routes left out. */
export function appRoutes(): AppRoute[] {
	const router = new FeatureFileRouter({ devRoutes: false, isServer: true });
	const entries = fs
		.globSync(router.glob())
		.sort()
		.map((file) => router.toRoute(file))
		.filter((entry) => entry !== undefined);

	return [
		...pageRoutes(entries.filter((entry) => entry.page)),
		...entries.filter((entry) => !entry.page).map(resourceRoute),
	];
}

/** The route rendering a pathname: the matching one with the most static segments, index routes winning over their layouts. */
export function matchRoute(routes: AppRoute[], pathname: string) {
	let best: { route: AppRoute; score: number } | null = null;

	for (const route of routes) {
		if (route.isLayout) continue;
		const score = matchScore(route.path, pathname);
		if (score === null) continue;
		const total = score + (route.isIndex ? 0.5 : 0);
		if (!best || total > best.score) best = { route, score: total };
	}

	return best?.route ?? null;
}

function pageRoutes(entries: RouteManifestEntry[]) {
	const routes: AppRoute[] = [];

	const visit = (nodes: RouteTreeEntry[], parents: AppRoute[]) => {
		for (const node of nodes) {
			const parentPath = parents.at(-1)?.path ?? "";
			const routePath = patternBelow(parentPath, node.path);
			const file = repoPath(node.$component!.src);
			const serverFunctions = serverFunctionsOf(file);
			const hasOwnSegment = routePath !== parentPath;

			const route: AppRoute = {
				path: routePath,
				file,
				isIndex: !hasOwnSegment && !node.children,
				isLayout: !hasOwnSegment && Boolean(node.children),
				hasComponent: true,
				reads: serverFunctions.filter(isQuery),
				writes: serverFunctions.filter((ref) => !isQuery(ref)),
				parents,
			};
			routes.push(route);
			visit(node.children ?? [], [...parents, route]);
		}
	};
	visit(buildRouteTree(entries), []);

	return routes;
}

function resourceRoute(entry: RouteManifestEntry): AppRoute {
	const { src, pick } = entry.$handlers as ModuleRef;
	const file = repoPath(src);
	const toRef = (name: string) => ({ file, name });

	return {
		path: entry.path,
		file,
		isIndex: false,
		isLayout: false,
		hasComponent: false,
		reads: pick.filter((name) => name === "GET").map(toRef),
		writes: WRITE_METHODS.filter((name) => pick.includes(name)).map(toRef),
		parents: [],
	};
}

function repoPath(file: string) {
	return path.relative(ROOT, file).split(path.sep).join("/");
}

function isQuery(ref: DeclarationRef) {
	return ref.file.endsWith("-queries.ts");
}

const serverFunctionsCache = createCache<string, DeclarationRef[]>();

/**
 * The server functions a route module calls, itself or through the files it is made of: those of its own feature, and
 * a component of another feature the module itself renders with the files of that feature.
 */
function serverFunctionsOf(routeFile: string) {
	const cached = serverFunctionsCache.get(routeFile);
	if (cached) return cached;

	const visited = new Set([routeFile]);
	const found = new Map<string, DeclarationRef>();

	for (const filePath of visited) {
		const file = parseFile(filePath);
		const isFollowed = (importedFile: string) =>
			isClientFile(importedFile) &&
			(featureDirOf(importedFile) === featureDirOf(filePath) ||
				(filePath === routeFile && importedFile.endsWith(".tsx")));

		for (const entry of file.imports) {
			const resolved = resolveImport(filePath, entry.moduleRequest.value);
			if (!resolved) continue;

			if (SERVER_FUNCTIONS_FILE_REGEX.test(resolved)) {
				for (const specifier of entry.entries) {
					if (specifier.isType) continue;
					const names =
						specifier.importName.kind === "NamespaceObject"
							? membersOf(file, specifier.localName.value)
							: [specifier.importName.name ?? "default"];
					for (const name of names.filter(isFunctionName)) {
						found.set(`${resolved}#${name}`, { file: resolved, name });
					}
				}
			} else if (isFollowed(resolved)) {
				visited.add(resolved);
			}
		}

		for (const [, specifier] of readSource(filePath).matchAll(
			/\bimport\("([^"]+)"\)/g,
		)) {
			const resolved = resolveImport(filePath, specifier);
			if (resolved && isFollowed(resolved)) {
				visited.add(resolved);
			}
		}
	}

	const serverFunctions = [...found.values()].sort((a, b) =>
		a.name.localeCompare(b.name),
	);
	serverFunctionsCache.set(routeFile, serverFunctions);
	return serverFunctions;
}

/** Query and mutation files also export constants (`TOURNAMENT_LAYOUT_KEYS`). */
function isFunctionName(name: string) {
	return /^[a-z]/.test(name);
}

function isClientFile(file: string) {
	return (
		featureDirOf(file) !== undefined &&
		/\.tsx?$/.test(file) &&
		!file.includes(".server.")
	);
}

function featureDirOf(file: string) {
	return file.match(/^app\/features\/[^/]+\//)?.[0];
}

/** Members read of the namespace import `namespace` in the file. */
function membersOf(file: ParsedFile, namespace: string) {
	const members = new Set<string>();
	walk(file.program, (node) => {
		if (
			node.type === "MemberExpression" &&
			!node.computed &&
			node.object.type === "Identifier" &&
			node.object.name === namespace &&
			node.property.type === "Identifier"
		) {
			members.add(node.property.name);
		}
		return undefined;
	});

	return [...members];
}

function readSource(file: string) {
	return fs.existsSync(path.join(ROOT, file))
		? fs.readFileSync(path.join(ROOT, file), "utf8")
		: "";
}

function matchScore(pattern: string, pathname: string): number | null {
	const patternSegments = pattern.split("/").filter(Boolean);
	const pathSegments = pathname.split("/").filter(Boolean);
	let score = 0;
	let index = 0;

	for (const segment of patternSegments) {
		if (segment.startsWith("*")) return score;

		const pathSegment = pathSegments[index];
		const isOptional = segment.endsWith("?");
		if (pathSegment === undefined) {
			if (isOptional) continue;
			return null;
		}

		if (segment.startsWith(":")) {
			score += 1;
		} else if (segment.replace(/\?$/, "") === decodeURIComponent(pathSegment)) {
			score += 10;
		} else if (isOptional) {
			continue;
		} else {
			return null;
		}
		index++;
	}

	return index === pathSegments.length ? score : null;
}
