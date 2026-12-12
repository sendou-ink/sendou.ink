import fs from "node:fs";
import path from "node:path";
import type { Argument, Expression, Node, ObjectExpression } from "oxc-parser";
import { lineOf, type ParsedFile, parseFile, ROOT } from "./ast.ts";
import { resolveImport } from "./source-index.ts";

const ROUTES_FILE = "app/routes.ts";
const RESOURCE_ROUTES_FILE = "app/resource-routes.server.ts";

export interface AppRoute {
	/** Full path pattern, e.g. `/scrims/:id`. */
	path: string;
	/** The route module: a page's component, a resource route's `loader`/`action` module. */
	file: string;
	/** Where the route's `loader` and `action` are reached from: a page's remote module, a resource route's own module. */
	dataFile: string;
	/** File of the route's declaration, `app/routes.ts` or `app/resource-routes.server.ts`. */
	declarationFile: string;
	/** Line of the route's declaration. */
	line: number;
	isIndex: boolean;
	/** Wraps its child routes without a path segment of its own. */
	isLayout: boolean;
	/** Renders a page (as opposed to a resource route, only data or a file). */
	hasComponent: boolean;
	hasLoader: boolean;
	hasAction: boolean;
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
				file,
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
	file: ParsedFile,
	helper: string,
	options: ObjectExpression,
	line: number,
	parents: AppRoute[],
): AppRoute | null {
	if (helper !== "page" && helper !== "loaderOnlyPage") return null;

	const pattern = stringOf(property(options, "pattern")) || "/";
	const remoteFile = remoteFileOf(file, property(options, "remote"));
	const remote = remoteFile ? readSource(remoteFile) : "";
	const isLoaderOnly = helper === "loaderOnlyPage";
	const componentFile = importPathOf(property(options, "component"));

	return {
		path: pattern,
		file:
			(isLoaderOnly ? loaderModuleOf(remoteFile) : componentFile) ??
			remoteFile ??
			ROUTES_FILE,
		dataFile: remoteFile ?? ROUTES_FILE,
		declarationFile: ROUTES_FILE,
		line,
		isIndex: property(options, "index")?.type === "Literal",
		isLayout: property(options, "path") === undefined,
		hasComponent: !isLoaderOnly,
		hasLoader: /export async function load\b/.test(remote),
		hasAction: /export async function act\b/.test(remote),
		parents,
	};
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
				routes.push({
					path: pattern,
					file: routeFile,
					dataFile: routeFile,
					declarationFile: RESOURCE_ROUTES_FILE,
					line: lineOf(file, entry.start),
					isIndex: false,
					isLayout: false,
					hasComponent: false,
					hasLoader: exports(source, "loader"),
					hasAction: exports(source, "action"),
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

/** The remote module a page's `remote: identifier` was imported from. */
function remoteFileOf(file: ParsedFile, node: Node | undefined) {
	if (node?.type !== "Identifier") return null;

	for (const entry of file.imports) {
		const isImported = entry.entries.some(
			(specifier) => specifier.localName.value === node.name,
		);
		if (isImported)
			return resolveImport(ROUTES_FILE, entry.moduleRequest.value);
	}

	return null;
}

/** The module a loader-only page's remote module takes its `loader` from. */
function loaderModuleOf(remoteFile: string | null) {
	if (!remoteFile) return null;

	const loaderImport = parseFile(remoteFile).imports.find((entry) =>
		entry.entries.some((specifier) => specifier.localName.value === "loader"),
	);

	return loaderImport
		? resolveImport(remoteFile, loaderImport.moduleRequest.value)
		: null;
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

function exports(source: string, name: string) {
	return new RegExp(
		`export (async )?(const|function|let) ${name}\\b|export \\{[^}]*\\b${name}\\b[^}]*\\}`,
	).test(source);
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
