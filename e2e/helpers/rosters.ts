import type { Factories } from "./factories";
import { ROSTER_SIZE } from "./tournament";

/**
 * Full rosters for `TournamentFactory.createPlayed`, in seeding order. `anchorUserIds` take the
 * first seats, so they are on the top seed (which wins a played out bracket); fresh users fill the rest.
 */
export async function createRosters(
	factories: Factories,
	{
		teamCount,
		anchorUserIds = [],
	}: { teamCount: number; anchorUserIds?: number[] },
) {
	const fillers = await factories.UserFactory.createMany(
		teamCount * ROSTER_SIZE - anchorUserIds.length,
	);
	const userIds = [...anchorUserIds, ...fillers.map((filler) => filler.id)];

	return Array.from({ length: teamCount }, (_, teamIndex) =>
		userIds.slice(teamIndex * ROSTER_SIZE, (teamIndex + 1) * ROSTER_SIZE),
	);
}
