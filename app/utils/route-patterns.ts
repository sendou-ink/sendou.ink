/** Matching paths against route patterns (`/to/:id`, `/translate/:language?`, `*`) outside the router. */
import type { RouteDefinition } from "@solidjs/router";

export interface PatternMatch {
	pattern: string;
	params: Record<string, string>;
}

const compiledPatterns = new Map<string, { regex: RegExp; names: string[] }>();

/** The full patterns of every page route, the catch-all 404 route left out. */
export function pagePatternsOf(routes: RouteDefinition[]): string[] {
	return routes.flatMap((route) => {
		const page = route.info?.page as
			| { pattern: string; notFound?: boolean }
			| undefined;

		return [
			...(page && !page.notFound ? [page.pattern] : []),
			...pagePatternsOf((route.children ?? []) as RouteDefinition[]),
		];
	});
}

/** The most specific of the patterns that fully matches the path, and its params. */
export function leafPatternMatch(
	patterns: readonly string[],
	pathname: string,
): PatternMatch | null {
	let best: (PatternMatch & { score: number }) | null = null;
	for (const pattern of patterns) {
		const score = patternScore(pattern);
		if (best && score <= best.score) continue;

		const params = matchPattern(pattern, pathname);
		if (params) best = { pattern, params, score };
	}

	return best ? { pattern: best.pattern, params: best.params } : null;
}

/** Params of the path if it matches the pattern (as a prefix if `asPrefix`), `null` otherwise. */
export function matchPattern(
	pattern: string,
	pathname: string,
	{ asPrefix = false }: { asPrefix?: boolean } = {},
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
