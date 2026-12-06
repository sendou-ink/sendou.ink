import cachified from "@epic-web/cachified";
import { hoursToMilliseconds } from "date-fns";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { cache, ttl } from "~/utils/cache.server";
import { IS_E2E_TEST_RUN } from "~/utils/e2e";

/**
 * Whether Splattercolor Screen is banned in the match because one of its players avoids it.
 * Cached so a preference changed after the match started doesn't change its weapon selection.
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
