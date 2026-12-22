/**
 * How a player has done with and against every other player, worked out from the sets they played.
 * SendouQ matches and tournament sets are both given as `PlayedSet`s. Maps count for the players who
 * were on them, the set as a whole only for the roster each team used the most during it.
 */

import * as R from "remeda";

/** A finished set. `teamId` is a group id in SendouQ and a tournament team id in tournaments. */
export interface PlayedSet {
	winnerTeamId: number;
	/** Every game of the set in the order played, also those the player sat out. */
	games: Array<{
		winnerTeamId: number;
		participants: Array<{ userId: number; teamId: number }>;
	}>;
}

/** Record of the player's maps and sets played with (or against) `otherUserId`. */
export interface PlayerResult {
	otherUserId: number;
	mapWins: number;
	mapLosses: number;
	setWins: number;
	setLosses: number;
}

/** Record of the player's sets, and of those with each mate and against each enemy, most played first. */
export function summarize(userId: number, playedSets: PlayedSet[]) {
	const sets = { wins: 0, losses: 0 };
	const mates = new Map<number, PlayerResult>();
	const enemies = new Map<number, PlayerResult>();

	const addToOthers = (
		participants: PlayedSet["games"][number]["participants"],
		ownTeamId: number,
		field: Exclude<keyof PlayerResult, "otherUserId">,
	) => {
		for (const { userId: otherUserId, teamId } of participants) {
			if (otherUserId === userId) continue;

			const results = teamId === ownTeamId ? mates : enemies;
			const result = results.get(otherUserId) ?? emptyResult(otherUserId);
			result[field]++;
			results.set(otherUserId, result);
		}
	};

	for (const set of playedSets) {
		for (const { participants, winnerTeamId } of set.games) {
			const ownTeamId = teamIdOf(userId, participants);
			if (typeof ownTeamId !== "number") continue;

			addToOthers(
				participants,
				ownTeamId,
				winnerTeamId === ownTeamId ? "mapWins" : "mapLosses",
			);
		}

		const rosters = mostUsedRosters(set.games);
		const ownTeamId = teamIdOf(userId, rosters);
		if (typeof ownTeamId !== "number") continue;

		const won = set.winnerTeamId === ownTeamId;
		sets[won ? "wins" : "losses"]++;
		addToOthers(rosters, ownTeamId, won ? "setWins" : "setLosses");
	}

	return {
		sets,
		mates: sortedByMostPlayed(mates),
		enemies: sortedByMostPlayed(enemies),
	};
}

function emptyResult(otherUserId: number): PlayerResult {
	return { otherUserId, mapWins: 0, mapLosses: 0, setWins: 0, setLosses: 0 };
}

function teamIdOf(
	userId: number,
	participants: PlayedSet["games"][number]["participants"],
) {
	return participants.find((participant) => participant.userId === userId)
		?.teamId;
}

/** Players of the roster each team used for the most games, the one used first if tied. */
function mostUsedRosters(games: PlayedSet["games"]) {
	const [firstGame] = games;
	// SendouQ games share one list, there are no subs
	if (games.every((game) => game.participants === firstGame.participants)) {
		return firstGame?.participants ?? [];
	}

	const teamIds = R.unique(
		games.flatMap((game) => game.participants.map(({ teamId }) => teamId)),
	);

	return teamIds.flatMap((teamId) => {
		const rosters = games
			.map((game) =>
				game.participants.filter(
					(participant) => participant.teamId === teamId,
				),
			)
			.filter((roster) => roster.length > 0);
		const rostersByPlayers = Object.values(
			R.groupBy(rosters, (roster) =>
				roster
					.map(({ userId }) => userId)
					.toSorted((a, b) => a - b)
					.join("-"),
			),
		);

		return (
			R.firstBy(rostersByPlayers, [(uses) => uses.length, "desc"])?.[0] ?? []
		);
	});
}

function sortedByMostPlayed(results: Map<number, PlayerResult>) {
	return R.sortBy(
		Array.from(results.values()),
		[(result) => result.setWins + result.setLosses, "desc"],
		[(result) => result.mapWins + result.mapLosses, "desc"],
	);
}
