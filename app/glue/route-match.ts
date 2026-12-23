/** Matching a path against the Solid route table outside the router, e.g. to load route modules before rendering. */
import type { RouteDefinition } from "@solidjs/router";
import { matchPattern, patternScore } from "~/utils/route-patterns";
import type { PageRouteInfo } from "./route-table";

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
			if (
				info &&
				matchPattern(info.pattern, pathname, { asPrefix: Boolean(children) })
			) {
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
				const params = matchPattern(info.pattern, pathname);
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
