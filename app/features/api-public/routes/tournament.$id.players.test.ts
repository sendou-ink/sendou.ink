import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { wrappedLoader } from "~/utils/Test";
import type { GetTournamentPlayersResponse } from "../schema";
import { loader } from "./tournament.$id.players";

const users = UserFactory.pool();

const playersLoader = wrappedLoader<Response>({ loader });

const fetchPlayers = async (tournamentId: number) => {
	const response = await playersLoader({
		params: { id: String(tournamentId) },
	});

	return (await response.json()) as GetTournamentPlayersResponse;
};

/** Four one-player teams in a single elimination bracket of SZ Bo3 sets, started. */
const startedTournament = async () => {
	const tournament = await TournamentFactory.create({
		authorId: users.id(1),
		minMembersPerTeam: 1,
	});

	for (const userId of users.ids()) {
		await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [userId] },
			{ isCheckedIn: true },
		);
	}

	const [semifinalOne, semifinalTwo] = await TournamentFactory.startBracket(
		tournament.id,
	);

	return {
		tournamentId: tournament.id,
		semifinals: [semifinalOne, semifinalTwo],
	};
};

describe("GET /api/tournament/:id/players", () => {
	beforeEach(async () => {
		await users.create(4);
	});

	test("lists every player once with each match they played a map of once", async () => {
		const { tournamentId, semifinals } = await startedTournament();
		await TournamentFactory.playMatches(tournamentId);
		const [final] = await TournamentFactory.playMatches(tournamentId);

		const players = await fetchPlayers(tournamentId);
		const semifinalIds = semifinals.map((match) => match.id);
		const playedFinal = (player: GetTournamentPlayersResponse[number]) =>
			player.matchIds.includes(final.id);

		expect(players.map((player) => player.userId)).toEqual(users.ids());
		for (const player of players) {
			expect(
				semifinalIds.filter((matchId) => player.matchIds.includes(matchId)),
			).toHaveLength(1);
		}
		expect(
			players.filter(playedFinal).map((player) => player.matchIds.length),
		).toEqual([2, 2]);
		expect(
			players
				.filter((player) => !playedFinal(player))
				.map((player) => player.matchIds.length),
		).toEqual([1, 1]);
	});

	test("includes a match once its first map is reported", async () => {
		const { tournamentId, semifinals } = await startedTournament();

		expect(await fetchPlayers(tournamentId)).toEqual([]);

		await TournamentFactory.playMatches(tournamentId, {
			matchIds: [semifinals[0].id],
			mapCount: 1,
		});

		const players = await fetchPlayers(tournamentId);

		expect(players).toHaveLength(2);
		for (const player of players) {
			expect(player.matchIds).toEqual([semifinals[0].id]);
		}
	});
});
