import fs from "node:fs";
import path from "node:path";
import type { Argument, Expression, Node, ObjectExpression } from "oxc-parser";
import {
	createCache,
	lineOf,
	type ParsedFile,
	parseFile,
	ROOT,
	walk,
} from "./ast.ts";
import type { DeclarationRef } from "./data-access.ts";
import { resolveImport } from "./source-index.ts";

const ROUTES_FILE = "app/routes.ts";
const RESOURCE_ROUTES_FILE = "app/resource-routes.server.ts";
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];
/** Files declaring the server functions pages call. */
const SERVER_FUNCTIONS_FILE_REGEX = /^app\/features\/[^/]+\/api\/[^/]+\.ts$/;

export interface AppRoute {
	/** Full path pattern, e.g. `/scrims/:id`. */
	path: string;
	/** The route module: a page's component, a resource route's module of handlers. */
	file: string;
	/** File of the route's declaration, `app/routes.ts` or `app/resource-routes.server.ts`. */
	declarationFile: string;
	/** Line of the route's declaration. */
	line: number;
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

/** Every page route of `app/routes.ts` and resource route of `app/resource-routes.server.ts`, dev only routes left out. */
export function appRoutes(): AppRoute[] {
	const pages = pageRoutes();
	const pageFiles = new Set(pages.map((route) => route.file));

	return [
		...pages,
		...resourceRoutes().filter((route) => !pageFiles.has(route.file)),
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

function pageRoutes() {
	const file = parseFile(ROUTES_FILE);
	const routes: AppRoute[] = [];

	const visit = (elements: Argument[], parents: AppRoute[]) => {
		for (const element of elements) {
			// `...(devOnly ? [...] : [])`: the dev only routes
			if (element.type === "SpreadElement") continue;
			const node = unwrap(element);
			if (node.type !== "CallExpression" || node.callee.type !== "Identifier") {
				continue;
			}
			const options = node.arguments[0];
			if (options?.type !== "ObjectExpression") continue;

			const route = describePage(
				node.callee.name,
				options,
				lineOf(file, node.start),
				parents,
			);
			if (!route) continue;
			routes.push(route);
			visit(arrayOf(property(options, "children")), [...parents, route]);
		}
	};

	for (const statement of file.program.body) {
		if (statement.type !== "ExportNamedDeclaration") continue;
		const declaration = statement.declaration;
		if (declaration?.type !== "VariableDeclaration") continue;
		for (const declarator of declaration.declarations) {
			if (
				declarator.id.type === "Identifier" &&
				declarator.id.name === "routes" &&
				declarator.init
			) {
				visit(arrayOf(declarator.init), []);
			}
		}
	}

	return routes;
}

function describePage(
	helper: string,
	options: ObjectExpression,
	line: number,
	parents: AppRoute[],
): AppRoute | null {
	if (helper !== "page") return null;

	const pattern = stringOf(property(options, "pattern")) || "/";
	const routeFile = importPathOf(property(options, "component")) ?? ROUTES_FILE;
	const serverFunctions = serverFunctionsOf(routeFile);
	const isLayout = property(options, "path") === undefined;

	return {
		path: pattern,
		file: routeFile,
		declarationFile: ROUTES_FILE,
		line,
		isIndex: !isLayout && parents.at(-1)?.path === pattern,
		isLayout,
		hasComponent: true,
		reads: serverFunctions.filter(isQuery),
		writes: serverFunctions.filter((ref) => !isQuery(ref)),
		parents,
	};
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

function resourceRoutes() {
	const file = parseFile(RESOURCE_ROUTES_FILE);
	const devPatterns = devResourcePatterns();
	const routes: AppRoute[] = [];

	for (const statement of file.program.body) {
		if (statement.type !== "ExportNamedDeclaration") continue;
		const declaration = statement.declaration;
		if (declaration?.type !== "VariableDeclaration") continue;
		for (const declarator of declaration.declarations) {
			if (
				declarator.id.type !== "Identifier" ||
				declarator.id.name !== "resourceRoutes" ||
				declarator.init?.type !== "ObjectExpression"
			) {
				continue;
			}

			for (const entry of declarator.init.properties) {
				if (
					entry.type !== "Property" ||
					entry.value.type !== "ObjectExpression"
				) {
					continue;
				}
				const pattern = stringOf(entry.key as Argument);
				if (!pattern || devPatterns.has(pattern)) continue;

				const specifier = importSpecifierOf(property(entry.value, "load"));
				const routeFile = specifier
					? resolveImport(RESOURCE_ROUTES_FILE, specifier)
					: null;
				if (!routeFile) continue;

				const source = readSource(routeFile);
				const toRef = (name: string) => ({ file: routeFile, name });
				routes.push({
					path: pattern,
					file: routeFile,
					declarationFile: RESOURCE_ROUTES_FILE,
					line: lineOf(file, entry.start),
					isIndex: false,
					isLayout: false,
					hasComponent: false,
					reads: exportsOf(source, ["GET"]).map(toRef),
					writes: exportsOf(source, WRITE_METHODS).map(toRef),
					parents: [],
				});
			}
		}
	}

	return routes;
}

function devResourcePatterns() {
	const file = parseFile(ROUTES_FILE);
	const patterns = new Set<string>();

	for (const statement of file.program.body) {
		if (statement.type !== "ExportNamedDeclaration") continue;
		const declaration = statement.declaration;
		if (declaration?.type !== "VariableDeclaration") continue;
		for (const declarator of declaration.declarations) {
			if (
				declarator.id.type === "Identifier" &&
				declarator.id.name === "DEV_RESOURCE_PATTERNS" &&
				declarator.init
			) {
				for (const element of arrayOf(declarator.init)) {
					patterns.add(stringOf(element));
				}
			}
		}
	}

	return patterns;
}

/** `lazy(() => import("./x.tsx"))` → `app/x.tsx`. */
function importPathOf(node: Node | undefined) {
	const specifier = importSpecifierOf(node);

	return specifier ? resolveImport(ROUTES_FILE, specifier) : null;
}

function importSpecifierOf(node: Node | undefined): string | null {
	if (!node) return null;
	let found: string | null = null;

	const visit = (current: unknown) => {
		if (found || !current || typeof current !== "object") return;
		const candidate = current as Node;
		if (
			candidate.type === "ImportExpression" &&
			candidate.source.type === "Literal" &&
			typeof candidate.source.value === "string"
		) {
			found = candidate.source.value;
			return;
		}
		for (const value of Object.values(candidate)) {
			if (Array.isArray(value)) value.forEach(visit);
			else if (value && typeof value === "object") visit(value);
		}
	};
	visit(node);

	return found;
}

function property(object: ObjectExpression, name: string) {
	for (const entry of object.properties) {
		if (
			entry.type === "Property" &&
			((entry.key.type === "Identifier" && entry.key.name === name) ||
				(entry.key.type === "Literal" && entry.key.value === name))
		) {
			return entry.value as Expression;
		}
	}

	return undefined;
}

function readSource(file: string) {
	return fs.existsSync(path.join(ROOT, file))
		? fs.readFileSync(path.join(ROOT, file), "utf8")
		: "";
}

function exportsOf(source: string, names: string[]) {
	return names.filter((name) =>
		new RegExp(
			`export (async )?(const|function|let) ${name}\\b|export \\{[^}]*\\b${name}\\b[^}]*\\}`,
		).test(source),
	);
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

function arrayOf(node: Node | undefined): Argument[] {
	const unwrapped = node ? unwrap(node) : null;
	return unwrapped?.type === "ArrayExpression"
		? (unwrapped.elements.filter(Boolean) as Argument[])
		: [];
}

function stringOf(node: Node | undefined) {
	return node?.type === "Literal" && typeof node.value === "string"
		? node.value
		: "";
}

function unwrap(node: Node): Expression {
	const expression = node as Expression;
	if (
		expression.type === "TSAsExpression" ||
		expression.type === "TSSatisfiesExpression" ||
		expression.type === "ParenthesizedExpression"
	) {
		return unwrap(expression.expression);
	}
	return expression;
}
