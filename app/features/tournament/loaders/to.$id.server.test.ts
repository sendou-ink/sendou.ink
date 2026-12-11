import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import {
	CAST_ACCOUNT,
	createUnstartedTournament,
} from "~/features/tournament-stream-queue/tests/fixtures";
import { wrappedLoader } from "~/utils/Test";
import { loader, type TournamentLoaderData } from "./to.$id.server";

const tournamentLoader = wrappedLoader<TournamentLoaderData>({ loader });

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const playerId = () => users.id(2);

const createTournamentWithQueuedPair = async () => {
	const tournament = await createUnstartedTournament({
		authorId: organizerId(),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
	});
	const [queueable] = StreamQueueBoard.queueablePairs(
		await tournamentFromDB(tournament.id),
	);
	await TournamentFactory.queuePair({
		tournamentId: tournament.id,
		pair: queueable.pair,
		twitchAccount: CAST_ACCOUNT,
	});

	return { params: { id: String(tournament.id) } };
};

describe("tournament layout loader stream queue", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("gives the organizer the pairs queued before their matches exist", async () => {
		const { params } = await createTournamentWithQueuedPair();

		const data = await tournamentLoader({ user: organizerId(), params });

		expect(data.tournament.ctx.streamQueue).toMatchObject([
			{ matchId: null, status: "NOT_STARTED" },
		]);
	});

	test.each([
		{ who: "a player", userId: playerId },
		{ who: "a logged out visitor", userId: () => undefined },
	])("leaves the queued pairs out for $who", async ({ userId }) => {
		const { params } = await createTournamentWithQueuedPair();

		const data = await tournamentLoader({ user: userId(), params });

		expect(data.tournament.ctx.streamQueue).toEqual([]);
	});
});
