import cachified from "@epic-web/cachified";
import { hoursToMilliseconds } from "date-fns";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { cache, ttl } from "~/utils/cache.server";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";

/**
 * Whether Splattercolor Screen is banned in the match because one of its players avoids it.
 * Decided the first time the match is looked at with both opponents known (in round robin that
 * can be as early as the bracket starting, in Swiss when the round starts). Intended: neither a
 * preference changed later nor a roster change (a sub joining or a player leaving) should change
 * whether Screen is allowed for the set.
 *
 * The freeze is only an in-memory cache (48 h TTL, LRU): a restart, eviction or expiry decides
 * again from the roster at that moment.
 */
export function cachedMatchNoScreen({
	matchId,
	opponentOneId,
	opponentTwoId,
	playerIds,
}: {
	matchId: number;
	opponentOneId: number;
	opponentTwoId: number;
	/** Members of both teams */
	playerIds: number[];
}) {
	return cachified({
		key: `no-screen-mid-${matchId}-${opponentOneId}-${opponentTwoId}`,
		cache,
		// avoid preferences from other test runs leaking in
		ttl: IS_E2E_TEST_RUN ? -1 : ttl(hoursToMilliseconds(48)),
		getFreshValue() {
			return UserRepository.anyUserPrefersNoScreen(playerIds);
		},
	});
}
