import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	CAST_ACCOUNT,
	createStartedTournament,
	createUnstartedTournament,
} from "~/features/tournament-stream-queue/tests/fixtures";
import { wrappedLoader } from "~/utils/Test";
import type { GetCastedTournamentMatchesResponse } from "../schema";
import { loader } from "./tournament.$id.casted";

const users = UserFactory.pool();

const castedLoader = wrappedLoader<Response>({ loader });

const fetchCasted = async (tournamentId: number) => {
	const response = await castedLoader({
		params: { id: String(tournamentId) },
	});

	return (await response.json()) as GetCastedTournamentMatchesResponse;
};

const teamRosters = () => R.chunk(users.ids().slice(1), 4);

const channelOf = (account: string) => ({
	type: "TWITCH",
	channelId: account,
	url: `https://twitch.tv/${account}`,
});

describe("GET /api/tournament/:id/casted", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("lists the on-stream matches as current and the other queued matches as future, in queue order", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createStartedTournament({
			authorId: users.id(1),
			teamRosters: teamRosters(),
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: CAST_ACCOUNT,
			isHeld: true,
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: secondId,
			twitchAccount: CAST_ACCOUNT,
		});

		expect(await fetchCasted(tournamentId)).toEqual({
			current: [{ matchId: firstId, channel: channelOf(CAST_ACCOUNT) }],
			future: [
				{ matchId: finalId, channel: channelOf(CAST_ACCOUNT) },
				{ matchId: secondId, channel: channelOf(CAST_ACCOUNT) },
			],
		});
	});

	test("leaves out a queued match played off stream", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
		} = await createStartedTournament({
			authorId: users.id(1),
			teamRosters: teamRosters(),
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});
		await TournamentFactory.playMatches(tournamentId, { matchIds: [firstId] });

		expect(await fetchCasted(tournamentId)).toEqual({
			current: [],
			future: [],
		});
	});

	test("lists nothing once the tournament is finalized, its last match staying on stream", async () => {
		const { tournamentId, finalId } = await createStartedTournament({
			authorId: users.id(1),
			teamRosters: teamRosters(),
		});
		await TournamentFactory.playMatches(tournamentId);
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: CAST_ACCOUNT,
		});

		await TournamentFactory.playMatches(tournamentId);

		await TournamentFactory.finalize(tournamentId);

		expect(await fetchCasted(tournamentId)).toEqual({
			current: [],
			future: [],
		});
	});

	test("leaves out a match queued before its bracket started", async () => {
		const tournament = await createUnstartedTournament({
			authorId: users.id(1),
			teamRosters: teamRosters(),
		});
		await TournamentFactory.queuePair({
			tournamentId: tournament.id,
			pair: {
				bracketIdx: 0,
				roundNumber: 1,
				teamOneId: tournament.teamIds[0],
				teamTwoId: tournament.teamIds[3],
			},
			twitchAccount: CAST_ACCOUNT,
		});

		expect(await fetchCasted(tournament.id)).toEqual({
			current: [],
			future: [],
		});
	});
});
