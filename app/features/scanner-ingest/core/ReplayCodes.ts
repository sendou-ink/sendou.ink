/**
 * Replay codes the scanner read off the in-game replay browser. The game only serves a replay
 * for a limited time after its upload and drops every replay on a version update, so a code is
 * worth showing only while it still opens.
 */
import * as Patches from "~/features/builds/core/Patches";
import { isAfter } from "~/utils/dates";

const REPLAY_VIEWABLE_DAYS = 30;

/**
 * No replay uploaded at or before can still be watched at `now`, for narrowing a
 * query before {@link isViewable} decides.
 */
export function viewableUploadedAfter(now: Temporal.Instant) {
	return now.subtract({ hours: 24 * REPLAY_VIEWABLE_DAYS });
}

/**
 * Whether a replay uploaded at `uploadedAt` can still be watched at `now`: under 30 days old and
 * uploaded on the game patch that is still current.
 *
 * @param uploadedAt the scan's upload time stands in for the replay's
 */
export function isViewable({
	uploadedAt,
	now,
}: {
	uploadedAt: Temporal.Instant;
	now: Temporal.Instant;
}): boolean {
	if (!isAfter(uploadedAt, viewableUploadedAfter(now))) return false;

	return Patches.currentAt(uploadedAt) === Patches.currentAt(now);
}
