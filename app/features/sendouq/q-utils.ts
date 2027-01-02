import { modesShort } from "~/modules/in-game-lists/modes";
import { accountCreatedInTheLastSixMonths } from "~/utils/users";
import type { SQGroup } from "./core/SendouQ.server";

export function userCanJoinQueueAt(
	user: { id: number; discordId: string },
	friendCode: { createdAt: Temporal.Instant; submitterUserId: number },
): "NOW" | Temporal.Instant {
	if (!accountCreatedInTheLastSixMonths(user.discordId)) return "NOW";

	// set by admin
	if (friendCode.submitterUserId !== user.id) return "NOW";

	const canJoinQueueAt = friendCode.createdAt.add({ hours: 24 });

	return Temporal.Instant.compare(canJoinQueueAt, Temporal.Now.instant()) < 0
		? "NOW"
		: canJoinQueueAt;
}

export function resolveFutureMatchModes(
	groupA: Pick<SQGroup, "modePreferences">,
	groupB: Pick<SQGroup, "modePreferences">,
) {
	const ourModes = groupA.modePreferences;
	const theirModes = groupB.modePreferences;

	const overlap = ourModes.filter((mode) => theirModes.includes(mode));
	if (overlap.length > 0) {
		return overlap;
	}

	const union = modesShort.filter(
		(mode) => ourModes.includes(mode) || theirModes.includes(mode),
	);

	return union;
}
