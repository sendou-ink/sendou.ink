/**
 * What a `revalidate` broadcast can have changed, so queries it can't have touched skip the refetch.
 * Scopes nest: `REPORTED_WEAPONS` (a weapon reported for a map of a set) lies within `MATCH_RESULTS` (a reported game
 * or pick/ban), that within `BRACKET_PROGRESS` (a set ending or reopening, moving the brackets' state too), and no
 * scope means anything may have changed.
 */
import type { RevalidateScope } from "../chat-types";

const NARROW_TO_WIDE: RevalidateScope[] = [
	"REPORTED_WEAPONS",
	"MATCH_RESULTS",
	"BRACKET_PROGRESS",
];

/** The narrowest scope covering both, `undefined` (anything changed) when either is. */
export function wider(
	a: RevalidateScope | undefined,
	b: RevalidateScope | undefined,
): RevalidateScope | undefined {
	if (!a || !b) return undefined;

	return NARROW_TO_WIDE.indexOf(a) >= NARROW_TO_WIDE.indexOf(b) ? a : b;
}

/** Whether a change of `scope` is covered by `outer`, e.g. match results by bracket progress. Never for an unscoped change. */
export function isWithin(
	scope: RevalidateScope | undefined,
	outer: RevalidateScope,
) {
	if (!scope) return false;

	return NARROW_TO_WIDE.indexOf(scope) <= NARROW_TO_WIDE.indexOf(outer);
}
