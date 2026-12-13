import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchToRequestFactory from "~/db/seed/factories/TournamentMatchToRequestFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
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

describe("tournament layout loader helpdesk waiting count", () => {
	beforeEach(async () => {
		await users.create(9);
	});

	/** A started tournament with an open, an assigned and a canceled post and a TO request, its helpdesk on unless `helpdesk` is false. */
	const createTournamentWithRequests = async ({ helpdesk = true } = {}) => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			helpdesk: helpdesk
				? { enabled: true, readBeforeAsking: null }
				: undefined,
		});
		for (const memberUserIds of R.chunk(users.ids().slice(1), 4)) {
			await TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds },
				{ isCheckedIn: true },
			);
		}
		await TournamentFactory.startBracket(tournament.id);
		const { matchId, teamId } = await TournamentFactory.firstPlayableMatch(
			tournament.id,
		);
		await TournamentMatchToRequestFactory.create({
			matchId,
			tournamentTeamId: teamId,
			requestedByUserId: playerId(),
		});

		const post = { authorId: playerId(), tournamentId: tournament.id };
		await HelpdeskPostFactory.create(post);
		await HelpdeskPostFactory.create(post, {
			assignedUserId: organizerId(),
		});
		await HelpdeskPostFactory.create(post, {
			resolved: { outcome: "CANCELED" },
		});

		return { params: { id: String(tournament.id) } };
	};

	test("counts the open posts and TO requests for the organizer", async () => {
		const { params } = await createTournamentWithRequests();

		const data = await tournamentLoader({ user: organizerId(), params });

		expect(data.helpdeskWaitingCount).toBe(2);
	});

	test("is left out for a player", async () => {
		const { params } = await createTournamentWithRequests();

		const data = await tournamentLoader({ user: playerId(), params });

		expect(data.helpdeskWaitingCount).toBeUndefined();
	});

	test("is left out while the helpdesk is off", async () => {
		const { params } = await createTournamentWithRequests({ helpdesk: false });

		const data = await tournamentLoader({ user: organizerId(), params });

		expect(data.helpdeskWaitingCount).toBeUndefined();
	});
});
