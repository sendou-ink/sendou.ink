import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import { CAST_ACCOUNT, createStartedTournament } from "../tests/fixtures";
import * as StreamQueueBoard from "./StreamQueueBoard";

const users = UserFactory.pool();

const createTournament = ({ isLan = false } = {}) =>
	createStartedTournament({
		authorId: users.id(1),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
		isLan,
	});

const boardOf = async (tournamentId: number) =>
	StreamQueueBoard.build(await tournamentFromDB(tournamentId));

const queue = (tournamentId: number, matchId: number, isHeld = false) =>
	TournamentFactory.queueMatch({
		tournamentId,
		matchId,
		twitchAccount: CAST_ACCOUNT,
		isHeld,
	});

describe("StreamQueueBoard.build", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("lists every unfinished match in play order, a match with a team still TBD included", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createTournament();

		const { upcoming } = await boardOf(tournamentId);

		expect(upcoming.map((match) => match.id)).toEqual([
			firstId,
			secondId,
			finalId,
		]);
	});

	test("leaves queued and finished matches out of the upcoming list", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createTournament();
		await queue(tournamentId, firstId);
		await TournamentFactory.playMatches(tournamentId, { matchIds: [secondId] });

		const { upcoming } = await boardOf(tournamentId);

		expect(upcoming.map((match) => match.id)).toEqual([finalId]);
	});

	test("pins the on-stream entry apart from the queue", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
		} = await createTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});
		await queue(tournamentId, secondId);

		const [channel] = (await boardOf(tournamentId)).channels;

		expect(channel.onStream?.match?.id).toBe(firstId);
		expect(channel.queue.map((entry) => entry.match?.id)).toEqual([secondId]);
		expect(channel.hasNext).toBe(true);
	});

	test("has no next match when only matches played off stream are queued", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
		} = await createTournament();
		await queue(tournamentId, firstId);
		await TournamentFactory.playMatches(tournamentId, { matchIds: [firstId] });

		const [channel] = (await boardOf(tournamentId)).channels;

		expect(channel.queue).toMatchObject([{ status: "FLAGGED" }]);
		expect(channel.hasNext).toBe(false);
	});

	test("never shows an entry as held in a LAN", async () => {
		const { tournamentId, finalId } = await createTournament({ isLan: true });
		await queue(tournamentId, finalId, true);

		const [channel] = (await boardOf(tournamentId)).channels;

		expect(channel.queue).toMatchObject([{ isHeld: false }]);
	});
});
