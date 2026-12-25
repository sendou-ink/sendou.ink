/** Matching paths against route patterns (`/to/:id`, `/translate/:language?`, `*`) outside the router. */
import type { RouteDefinition } from "@solidjs/router";

export interface PatternMatch {
	pattern: string;
	params: Record<string, string>;
}

interface CompiledPattern {
	regex: RegExp;
	names: string[];
}

const compiledFull = new Map<string, CompiledPattern>();
const compiledAsPrefix = new Map<string, CompiledPattern>();
const sortedPatterns = new WeakMap<readonly string[], string[]>();

/** The full patterns of every page route or only the `bare` ones, the catch-all 404 route left out. */
export function pagePatternsOf(
	routes: RouteDefinition[],
	{ bareOnly = false }: { bareOnly?: boolean } = {},
): string[] {
	return routes.flatMap((route) => {
		const page = route.info?.page as
			| { pattern: string; notFound?: boolean; bare?: boolean }
			| undefined;
		const isIncluded = page && !page.notFound && (!bareOnly || page.bare);

		return [
			...(isIncluded ? [page.pattern] : []),
			...pagePatternsOf((route.children ?? []) as RouteDefinition[], {
				bareOnly,
			}),
		];
	});
}

/** The full pattern of a route given its parent's. */
export function patternBelow(parentPattern: string, path: string) {
	return (
		`${parentPattern}/${path}`.replace(/\/+/g, "/").replace(/\/$/, "") || "/"
	);
}

/** The most specific of the patterns that fully matches the path, and its params. */
export function leafPatternMatch(
	patterns: readonly string[],
	pathname: string,
): PatternMatch | null {
	for (const pattern of mostSpecificFirst(patterns)) {
		const params = matchPattern(pattern, pathname);
		if (params) return { pattern, params };
	}

	return null;
}

/** Params of the path if it matches the pattern (as a prefix if `asPrefix`), `null` otherwise. */
export function matchPattern(
	pattern: string,
	pathname: string,
	{ asPrefix = false }: { asPrefix?: boolean } = {},
): Record<string, string> | null {
	const { regex, names } = compiledPattern(pattern, asPrefix);
	const result = regex.exec(
		pathname.endsWith("/") ? pathname.slice(0, -1) : pathname,
	);
	if (!result) return null;

	const params: Record<string, string> = {};
	for (const [i, name] of names.entries()) {
		const value = result[i + 1];
		if (value !== undefined) params[name] = decodedSegment(value);
	}

	return params;
}

/** The given params the pattern itself names, those of the pages below it left out. */
export function patternParams(
	pattern: string,
	params: Record<string, string | undefined>,
): Record<string, string> {
	const own: Record<string, string> = {};
	for (const name of compiledPattern(pattern, false).names) {
		const value = params[name];
		if (value !== undefined) own[name] = value;
	}

	return own;
}

/** How specific a pattern is: of two matching the same path the one with the higher score serves it. */
export function patternScore(pattern: string) {
	return pattern
		.split("/")
		.filter(Boolean)
		.reduce((score, segment) => {
			if (segment.startsWith("*")) return score - 2;
			if (segment.startsWith(":")) return score + 3;
			return score + 10;
		}, 0);
}

/** The segment as it is when it isn't valid percent-encoding (`100%`), as the router reads it. */
function decodedSegment(segment: string) {
	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
}

/** Sorted once per list: every request matches against the same ones. */
function mostSpecificFirst(patterns: readonly string[]) {
	const known = sortedPatterns.get(patterns);
	if (known) return known;

	const sorted = patterns.toSorted((a, b) => patternScore(b) - patternScore(a));
	sortedPatterns.set(patterns, sorted);

	return sorted;
}

function compiledPattern(pattern: string, asPrefix: boolean) {
	const compiledPatterns = asPrefix ? compiledAsPrefix : compiledFull;
	const cached = compiledPatterns.get(pattern);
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
		// in any case, as the router matches
		regex: new RegExp(`^${source}${asPrefix ? "(?:/.*)?" : "/?"}$`, "i"),
		names,
	};
	compiledPatterns.set(pattern, compiled);

	return compiled;
}
