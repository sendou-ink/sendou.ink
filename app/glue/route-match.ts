/** Matching a path against the Solid route table outside the router, e.g. to load route modules before rendering. */
import type { RouteDefinition } from "@solidjs/router";
import type { PageRouteInfo } from "./route-table";

const compiledPatterns = new Map<string, { regex: RegExp; names: string[] }>();

/** Page infos of every route whose full pattern matches the path, layouts as a prefix and leaves fully. */
export function pageInfosMatching(
	routes: RouteDefinition[],
	pathname: string,
): PageRouteInfo[] {
	const result: PageRouteInfo[] = [];

	const visit = (definitions: RouteDefinition[]) => {
		for (const definition of definitions) {
			const info = definition.info?.page as PageRouteInfo | undefined;
			const children = definition.children as RouteDefinition[] | undefined;
			if (info && matchPattern(info.pattern, pathname, Boolean(children))) {
				result.push(info);
			}
			if (children) visit(children);
		}
	};
	visit(routes);

	return result;
}

/**
 * The page route the path fully matches (the deepest one, static segments preferred) and its params. With
 * `index` (a form posted to `?index`) an index route wins over the layout on the same path.
 */
export function leafPageMatch(
	routes: RouteDefinition[],
	pathname: string,
	options: { index?: boolean } = {},
): { info: PageRouteInfo; params: Record<string, string> } | null {
	let best: {
		info: PageRouteInfo;
		params: Record<string, string>;
		score: number;
	} | null = null;

	const visit = (definitions: RouteDefinition[]) => {
		for (const definition of definitions) {
			const info = definition.info?.page as PageRouteInfo | undefined;
			if (info) {
				const params = matchPattern(info.pattern, pathname, false);
				const score = patternScore(info.pattern);
				const isBetter =
					!best ||
					score > best.score ||
					(options.index === true &&
						score === best.score &&
						info.index === true &&
						best.info.index !== true);
				if (params && isBetter) {
					best = { info, params, score };
				}
			}
			const children = definition.children as RouteDefinition[] | undefined;
			if (children) visit(children);
		}
	};
	visit(routes);

	return best;
}

/** The full patterns of every page route, the catch-all 404 route left out. */
export function pagePatternsOf(routes: RouteDefinition[]): string[] {
	const patterns: string[] = [];

	const visit = (definitions: RouteDefinition[]) => {
		for (const definition of definitions) {
			const info = definition.info?.page as PageRouteInfo | undefined;
			if (info && !info.notFound) patterns.push(info.pattern);
			const children = definition.children as RouteDefinition[] | undefined;
			if (children) visit(children);
		}
	};
	visit(routes);

	return patterns;
}

/** Whether a resource route (not a page) serves the path, ranked like the server ranks them, so a link to it needs a document request. */
export function isResourcePath(
	routes: RouteDefinition[],
	resourcePatterns: readonly string[],
	pathname: string,
): boolean {
	const page = leafPageMatch(routes, pathname);
	const pageScore =
		page && !page.info.notFound
			? patternScore(page.info.pattern)
			: Number.NEGATIVE_INFINITY;

	return resourcePatterns.some(
		(pattern) =>
			patternScore(pattern) >= pageScore &&
			matchPattern(pattern, pathname, false) !== null,
	);
}

/** The most specific of the patterns that fully matches the path, and its params. */
export function leafPatternMatch(
	patterns: readonly string[],
	pathname: string,
): { pattern: string; params: Record<string, string> } | null {
	let best: {
		pattern: string;
		params: Record<string, string>;
		score: number;
	} | null = null;
	for (const pattern of patterns) {
		const params = matchPattern(pattern, pathname, false);
		const score = patternScore(pattern);
		if (params && (!best || score > best.score)) {
			best = { pattern, params, score };
		}
	}

	return best ? { pattern: best.pattern, params: best.params } : null;
}

/** Params of the path if it matches the pattern (as a prefix if `asPrefix`), `null` otherwise. @internal */
function matchPattern(
	pattern: string,
	pathname: string,
	asPrefix: boolean,
): Record<string, string> | null {
	const { regex, names } = compiledPattern(pattern, asPrefix);
	const result = regex.exec(
		pathname === "/" ? "" : pathname.replace(/\/$/, ""),
	);
	if (!result) return null;

	const params: Record<string, string> = {};
	for (const [i, name] of names.entries()) {
		const value = result[i + 1];
		if (value !== undefined) params[name] = decodeURIComponent(value);
	}

	return params;
}

function compiledPattern(pattern: string, asPrefix: boolean) {
	const cacheKey = `${asPrefix ? "prefix" : "full"}:${pattern}`;
	const cached = compiledPatterns.get(cacheKey);
	if (cached) return cached;

	const names: string[] = [];
	const source = pattern
		.split("/")
		.filter(Boolean)
		.map((segment) => {
			if (segment.startsWith("*")) {
				names.push(segment.slice(1) || "*");
				return "(?:/(.*))?";
			}
			const param = segment.match(/^:([\w-]+)(\?)?$/);
			if (param) {
				names.push(param[1]);
				return param[2] ? "(?:/([^/]+))?" : "/([^/]+)";
			}

			return `/${segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
		})
		.join("");

	const compiled = {
		regex: new RegExp(`^${source}${asPrefix ? "(?:/.*)?" : "/?"}$`),
		names,
	};
	compiledPatterns.set(cacheKey, compiled);

	return compiled;
}

function patternScore(pattern: string) {
	return pattern
		.split("/")
		.filter(Boolean)
		.reduce((score, segment) => {
			if (segment.startsWith("*")) return score - 2;
			if (segment.startsWith(":")) return score + 3;
			return score + 10;
		}, 0);
}
