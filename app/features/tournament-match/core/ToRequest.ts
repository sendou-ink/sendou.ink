/**
 * "Request TO": a team asks the tournament's organizers to come to its match, also once it's over (e.g. to
 * reopen a wrongly reported set) until the tournament is finalized. A flag on the match (one open at a time,
 * only an organizer clears it) plus a line in the match chat, no helpdesk post. Only offered while the
 * tournament's helpdesk is on.
 */

import type { MatchStatus } from "~/features/tournament-bracket/core/engine";

/** Whether the viewer may ask for a TO in the match right now, provided none is open yet. */
export function canRequest({
	helpdeskEnabled,
	isFinalized,
	matchStatus,
	viewerTeamId,
}: {
	helpdeskEnabled: boolean;
	isFinalized: boolean;
	matchStatus: MatchStatus;
	/** The viewer's team when it plays in the match. */
	viewerTeamId: number | null;
}) {
	return (
		helpdeskEnabled &&
		!isFinalized &&
		matchStatus !== "PENDING" &&
		viewerTeamId !== null
	);
}
