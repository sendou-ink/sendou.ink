/**
 * A site ban as `User` stores it: without an end, until a time, or none. Lifting a timed ban doesn't touch the
 * columns, so whether a user is banned depends on the time it is asked at.
 */
import type { Tables } from "~/db/tables";
import { isDeepEqual } from "~/utils/deep-equal";

export type Ban = Pick<Tables["User"], "isBannedPermanently" | "bannedUntil">;

/** Whether the ban holds at `now`. A timed ban lifts at the second it ends. */
export function isActive(
	ban: Ban | null | undefined,
	now = Temporal.Now.instant(),
): boolean {
	if (!ban) return false;
	if (ban.isBannedPermanently) return true;

	return (
		ban.bannedUntil !== null &&
		Temporal.Instant.compare(ban.bannedUntil, now) > 0
	);
}

/**
 * The staff log entry the user's current or latest ban came from: the latest logged one when it set the ban still
 * in place. `null` without a ban, or for an automatic ban, which is never logged.
 */
export function sourceLogOf<T extends Ban>(
	ban: Ban,
	latestLog: T | null,
): T | null {
	if (!latestLog || isUnban(ban)) return null;

	return isDeepEqual(columnsOf(latestLog), columnsOf(ban)) ? latestLog : null;
}

/** Whether a logged ban is one being taken away. */
export function isUnban(ban: Ban) {
	return !ban.isBannedPermanently && ban.bannedUntil === null;
}

function columnsOf({ isBannedPermanently, bannedUntil }: Ban): Ban {
	return { isBannedPermanently, bannedUntil };
}
