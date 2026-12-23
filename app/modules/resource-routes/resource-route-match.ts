import {
	leafPatternMatch,
	type PatternMatch,
	patternScore,
} from "~/utils/route-patterns";

/**
 * The resource route serving a path and its params, `null` when none does or a page's pattern is more specific
 * (e.g. the page `/user-card/edit` over a resource route `/user-card/:id`).
 */
export function matchResourcePattern({
	pathname,
	resourcePatterns,
	pagePatterns,
}: {
	pathname: string;
	resourcePatterns: readonly string[];
	pagePatterns: readonly string[];
}): PatternMatch | null {
	const resource = leafPatternMatch(resourcePatterns, pathname);
	if (!resource) return null;

	const page = leafPatternMatch(pagePatterns, pathname);
	if (page && patternScore(page.pattern) > patternScore(resource.pattern)) {
		return null;
	}

	return resource;
}
