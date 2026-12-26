import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import type { RevalidateScope } from "./chat-types";
import * as RevalidateScopes from "./core/RevalidateScopes";

const BROADCAST_REVALIDATE_MAX_JITTER_MS = IS_E2E_TEST_RUN ? 250 : 1_500;

/**
 * By query key, the scope whose changes can't touch the query's data: revalidations of a broadcast within it
 * skip the query.
 */
const UNCHANGED_WITHIN_SCOPE: Record<string, RevalidateScope> = {
	// everything but the brackets' state. A set ending or reopening changes the statuses of its stream queue, which
	// the pages showing them read from their own queries
	tournamentLayout: "BRACKET_PROGRESS",
	// the brackets' state, which only match results leave as it was
	tournamentBracketsState: "MATCH_RESULTS",
	// the rooms change as a set's teams become known or the tournament ends, not with its own results
	tournamentMatchChatRooms: "MATCH_RESULTS",
	// the reported weapons are a query of their own
	tournamentMatchDetails: "REPORTED_WEAPONS",
	// the rooms change as the match ends or a group requeues, not with its maps' results
	sqMatchChatRooms: "MATCH_RESULTS",
	// the reported weapons are a query of their own
	sqMatchDetails: "REPORTED_WEAPONS",
	lobbyView: "REPORTED_WEAPONS",
	lobbyChatRooms: "REPORTED_WEAPONS",
	// what the scanner read doesn't depend on the reported weapons
	tournamentScannedTimelines: "REPORTED_WEAPONS",
	lobbyScannedTimelines: "REPORTED_WEAPONS",
	sqScannedTimelines: "REPORTED_WEAPONS",
};

/** The query keys of `useLiveQueries`, by how many mounted components named each. Browser only. */
const liveQueryKeyCounts = new Map<string, number>();
/** Live query keys no page listens to anymore, whose cached results may have missed broadcasts since. */
const leftLiveQueryKeys = new Set<string>();

/** Refetches what a change of `scope` may have touched, anything when there is none. */
type Revalidate = (scope: RevalidateScope | undefined) => void;

let scheduledBroadcast: { scope: RevalidateScope | undefined } | null = null;
let heldSubmissions = 0;
let deferredRevalidation: {
	revalidate: Revalidate;
	scope: RevalidateScope | undefined;
} | null = null;

/**
 * Holds broadcast revalidations back until the returned release is called, for while a mutation is in flight: its
 * answer refreshes the page itself. The held revalidation runs once, afterwards.
 */
export function holdRevalidations() {
	heldSubmissions++;

	let released = false;
	return () => {
		if (released) return;
		released = true;

		heldSubmissions--;
		if (heldSubmissions === 0 && deferredRevalidation) {
			const { revalidate, scope } = deferredRevalidation;
			deferredRevalidation = null;
			revalidate(scope);
		}
	};
}

/** Runs a broadcast triggered revalidation, once the mutations in flight are over (see {@link holdRevalidations}). */
export function revalidateWithScope(
	revalidate: Revalidate,
	scope: RevalidateScope | undefined,
) {
	if (heldSubmissions === 0) {
		revalidate(scope);
		return;
	}

	// like an absorbed broadcast, a deferred revalidation widens to cover both scopes
	deferredRevalidation = {
		revalidate,
		scope: deferredRevalidation
			? RevalidateScopes.wider(deferredRevalidation.scope, scope)
			: scope,
	};
}

/**
 * Runs a broadcast triggered revalidation after a random delay so a topic's clients do not all
 * refetch in the same instant (thundering herd on e.g. the SendouQ looking channel). A broadcast
 * arriving while one is scheduled is absorbed into it, widening its scope as needed.
 */
export function scheduleBroadcastRevalidation(
	revalidate: Revalidate,
	scope: RevalidateScope | undefined,
) {
	if (scheduledBroadcast) {
		scheduledBroadcast.scope = RevalidateScopes.wider(
			scheduledBroadcast.scope,
			scope,
		);
		return;
	}

	const pending = { scope };
	scheduledBroadcast = pending;
	setTimeout(() => {
		scheduledBroadcast = null;
		revalidateWithScope(revalidate, pending.scope);
	}, Math.random() * BROADCAST_REVALIDATE_MAX_JITTER_MS);
}

/**
 * Counts the query keys as live (refreshed by broadcast revalidations) until the returned
 * `release` is called. `missedKeys` are the ones live before that no page listened to since, whose cached
 * results may have missed broadcasts.
 */
export function trackLiveQueryKeys(keys: string[]) {
	const missedKeys = keys.filter((key) => leftLiveQueryKeys.has(key));
	for (const key of keys) {
		liveQueryKeyCounts.set(key, (liveQueryKeyCounts.get(key) ?? 0) + 1);
		leftLiveQueryKeys.delete(key);
	}

	const release = () => {
		for (const key of keys) {
			const count = (liveQueryKeyCounts.get(key) ?? 1) - 1;
			if (count > 0) {
				liveQueryKeyCounts.set(key, count);
			} else {
				liveQueryKeyCounts.delete(key);
				leftLiveQueryKeys.add(key);
			}
		}
	};

	return { missedKeys, release };
}

/** The query keys some mounted page keeps live, see {@link trackLiveQueryKeys}. */
export function liveQueryKeys() {
	return [...liveQueryKeyCounts.keys()];
}

/**
 * Whether a change of `scope` may have touched the query's data. Not when it lies within the scope that can't
 * (see {@link UNCHANGED_WITHIN_SCOPE}), e.g. the tournament's data for match results, the most frequent broadcast of
 * a live tournament.
 */
export function mayHaveChanged(
	queryKey: string,
	scope: RevalidateScope | undefined,
) {
	const unchangedWithin = UNCHANGED_WITHIN_SCOPE[queryKey];

	return !unchangedWithin || !RevalidateScopes.isWithin(scope, unchangedWithin);
}
