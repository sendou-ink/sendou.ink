import { IS_E2E_TEST_RUN } from "~/utils/e2e";
import type { RevalidateScope } from "./chat-types";
import * as RevalidateScopes from "./core/RevalidateScopes";

const BROADCAST_REVALIDATE_MAX_JITTER_MS = IS_E2E_TEST_RUN ? 250 : 1_500;
// past this a revalidation still counted as in flight is taken to be orphaned, not slow
const PENDING_REVALIDATION_STALE_MS = 30 * 1000;

/**
 * By route id, the scope whose changes can't touch the route's loader data: revalidations of a
 * broadcast or an own submission within it skip the loader (React Router's `shouldRevalidate` of the route).
 */
const UNCHANGED_WITHIN_SCOPE: Record<string, RevalidateScope> = {
	// everything but the brackets' state, which a set ending or reopening leaves as it was
	"features/tournament/routes/to.$id": "BRACKET_PROGRESS",
	// the brackets' state, which only match results leave as it was
	"features/tournament/routes/to.$id.layout": "MATCH_RESULTS",
};

let activeScope: RevalidateScope | null = null;
let pendingRevalidations = 0;
let oldestPendingStartedAt: number | null = null;
let revalidationGeneration = 0;
let scheduledBroadcast: { scope: RevalidateScope | null } | null = null;
let heldSubmissions = 0;
let deferredRevalidation: {
	revalidate: () => Promise<void>;
	scope: RevalidateScope | null;
} | null = null;

/**
 * Runs a fetcher submission, holding broadcast revalidations back until it has settled (its
 * redirect followed). React Router drops a fetcher's redirect when a navigation started after
 * the submission, and a revalidation is one: a broadcast landing mid-flight would leave the
 * user on the page with nothing happening. The held revalidation runs once, afterwards.
 */
export async function holdRevalidationsDuring(submission: () => Promise<void>) {
	const release = holdRevalidations();
	try {
		await submission();
	} finally {
		release();
	}
}

/** Holds broadcast revalidations back like {@link holdRevalidationsDuring} until the returned release is called. */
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
			revalidateWithScope(revalidate, scope ?? undefined);
		}
	};
}

/** Runs a broadcast triggered revalidation, remembering its scope while in flight so loaders the broadcast cannot have changed are skipped. */
export function revalidateWithScope(
	revalidate: () => Promise<void>,
	scope: RevalidateScope | undefined,
) {
	if (heldSubmissions > 0) {
		// like an absorbed broadcast, a deferred revalidation widens to cover both scopes
		deferredRevalidation = {
			revalidate,
			scope: deferredRevalidation
				? widerScope(deferredRevalidation.scope, scope)
				: (scope ?? null),
		};
		return;
	}

	forgetStalePendingRevalidations();

	// never narrow the scope of a revalidation already in flight
	activeScope =
		pendingRevalidations === 0
			? (scope ?? null)
			: widerScope(activeScope, scope);

	const generation = revalidationGeneration;
	if (pendingRevalidations === 0) {
		oldestPendingStartedAt = Date.now();
	}
	pendingRevalidations++;
	void revalidate().finally(() => {
		if (generation !== revalidationGeneration) return;

		pendingRevalidations--;
		if (pendingRevalidations === 0) {
			activeScope = null;
			oldestPendingStartedAt = null;
		}
	});
}

/**
 * Runs a broadcast triggered revalidation after a random delay so a topic's clients do not all
 * refetch in the same instant (thundering herd on e.g. the SendouQ looking channel). A broadcast
 * arriving while one is scheduled is absorbed into it, widening its scope as needed.
 */
export function scheduleBroadcastRevalidation(
	revalidate: () => Promise<void>,
	scope: RevalidateScope | undefined,
) {
	if (scheduledBroadcast) {
		scheduledBroadcast.scope = widerScope(scheduledBroadcast.scope, scope);
		return;
	}

	const pending: { scope: RevalidateScope | null } = { scope: scope ?? null };
	scheduledBroadcast = pending;
	setTimeout(() => {
		scheduledBroadcast = null;
		revalidateWithScope(revalidate, pending.scope ?? undefined);
	}, Math.random() * BROADCAST_REVALIDATE_MAX_JITTER_MS);
}

/**
 * Whether the route's loader is left out of the broadcast revalidation in flight: the broadcast's scope
 * lies within the one that can't touch the loader's data (see {@link UNCHANGED_WITHIN_SCOPE}), e.g. the
 * tournament's data for match results, the most frequent broadcast of a live tournament.
 */
export function skipsRevalidationInFlight(routeId: string) {
	const scope = UNCHANGED_WITHIN_SCOPE[routeId];

	return Boolean(
		scope && RevalidateScopes.isWithin(activeScope ?? undefined, scope),
	);
}

/** The submitter's counterpart of {@link skipsRevalidationInFlight}: whether the action answered with a `revalidateScope` that can't touch the route's loader data. */
export function skipsSubmissionRevalidation(
	routeId: string,
	actionResult: unknown,
) {
	const scope = UNCHANGED_WITHIN_SCOPE[routeId];
	const answered = (
		actionResult as { revalidateScope?: RevalidateScope } | null | undefined
	)?.revalidateScope;

	return Boolean(scope && RevalidateScopes.isWithin(answered, scope));
}

/**
 * Forgets revalidations counted as in flight for implausibly long: a `revalidate()` interrupted
 * by a navigation never settles and would leave `activeScope` stuck for the life of the tab.
 * Only the stuck case is forgotten, so a genuine in-flight one keeps its scope.
 */
function forgetStalePendingRevalidations() {
	const isStale =
		oldestPendingStartedAt !== null &&
		Date.now() - oldestPendingStartedAt >= PENDING_REVALIDATION_STALE_MS;
	if (!isStale) return;

	pendingRevalidations = 0;
	oldestPendingStartedAt = null;
	activeScope = null;
	revalidationGeneration++;
}

function widerScope(
	a: RevalidateScope | null,
	b: RevalidateScope | null | undefined,
) {
	return RevalidateScopes.wider(a ?? undefined, b ?? undefined) ?? null;
}
