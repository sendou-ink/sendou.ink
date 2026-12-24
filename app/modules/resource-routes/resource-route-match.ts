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

/**
 * Whether going from one path of the app to another has to load the document: the router has no page for a resource
 * route, and a `bare` page doesn't share the layout the others render in.
 */
export function needsDocumentLoad({
	from,
	to,
	resourcePatterns,
	pagePatterns,
	barePatterns,
}: {
	from: string;
	to: string;
	resourcePatterns: readonly string[];
	pagePatterns: readonly string[];
	barePatterns: readonly string[];
}) {
	if (matchResourcePattern({ pathname: to, resourcePatterns, pagePatterns })) {
		return true;
	}
	if (from === to) return false;

	return [from, to].some((path) => leafPatternMatch(barePatterns, path));
}
