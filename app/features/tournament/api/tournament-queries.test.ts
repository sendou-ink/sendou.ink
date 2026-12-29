import { addDays } from "date-fns";
import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as PrivateUserNoteFactory from "~/db/seed/factories/PrivateUserNoteFactory";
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
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { readQuery } from "~/utils/Test";
import * as queries from "./tournament-queries";

const tournamentLayoutOf = (tournamentId: string, user?: number) =>
	readQuery(() => queries.tournamentLayout(tournamentId), { user });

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

	return String(tournament.id);
};

describe("tournamentLayout stream queue", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("gives the organizer the pairs queued before their matches exist", async () => {
		const tournamentId = await createTournamentWithQueuedPair();

		const data = await tournamentLayoutOf(tournamentId, organizerId());

		expect(data.tournament.ctx.streamQueue).toMatchObject([
			{ matchId: null, status: "NOT_STARTED" },
		]);
	});

	test.each([
		{ who: "a player", userId: playerId },
		{ who: "a logged out visitor", userId: () => undefined },
	])("leaves the queued pairs out for $who", async ({ userId }) => {
		const tournamentId = await createTournamentWithQueuedPair();

		const data = await tournamentLayoutOf(tournamentId, userId());

		expect(data.tournament.ctx.streamQueue).toEqual([]);
	});
});

describe("tournamentLayout helpdesk waiting count", () => {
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

		return String(tournament.id);
	};

	test("counts the open posts and TO requests for the organizer", async () => {
		const tournamentId = await createTournamentWithRequests();

		const data = await tournamentLayoutOf(tournamentId, organizerId());

		expect(data.helpdeskWaitingCount).toBe(2);
	});

	test("is left out for a player", async () => {
		const tournamentId = await createTournamentWithRequests();

		const data = await tournamentLayoutOf(tournamentId, playerId());

		expect(data.helpdeskWaitingCount).toBeUndefined();
	});

	test("is left out while the helpdesk is off", async () => {
		const tournamentId = await createTournamentWithRequests({
			helpdesk: false,
		});

		const data = await tournamentLayoutOf(tournamentId, organizerId());

		expect(data.helpdeskWaitingCount).toBeUndefined();
	});
});

describe("private fields of the rosters", () => {
	const rosterReads = [
		{
			query: "tournamentTeamList",
			read: async (tournamentId: string, _teamId: string) => {
				const data = await queries.tournamentTeamList(tournamentId, 1);

				return data.teams;
			},
		},
		{
			query: "tournamentTeamPage",
			read: async (tournamentId: string, teamId: string) => {
				const data = await queries.tournamentTeamPage(tournamentId, teamId);

				return [data.team];
			},
		},
	];
	const viewers = [
		{ viewer: "the organizer", user: organizerId, isOrganizer: true },
		{ viewer: "a player", user: playerId, isOrganizer: false },
		{
			viewer: "a logged out viewer",
			user: () => undefined,
			isOrganizer: false,
		},
	];
	const cases = rosterReads.flatMap((read) =>
		viewers.flatMap((viewer) =>
			[false, true].map((isStarted) => ({
				...read,
				...viewer,
				isStarted,
				when: isStarted ? "after" : "before",
			})),
		),
	);

	beforeEach(async () => {
		await users.create(3, (index) => ({
			discordId: UserFactory.discordIdCreatedAt(new Date(), index),
		}));
	});

	const createTournament = async ({ isStarted }: { isStarted: boolean }) => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			minMembersPerTeam: 1,
		});
		const createTeam = (userId: number) =>
			TournamentTeamFactory.create(
				{ tournamentId: tournament.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
		const team = await createTeam(playerId());
		await createTeam(users.id(3));
		if (isStarted) await TournamentFactory.startBracket(tournament.id);

		return { tournamentId: String(tournament.id), teamId: String(team.id) };
	};

	test.each(cases)(
		"$query: $viewer $when the start",
		async ({ read, user, isOrganizer, isStarted }) => {
			const { tournamentId, teamId } = await createTournament({ isStarted });

			const teams = await readQuery(() => read(tournamentId, teamId), {
				user: user(),
			});

			const player = teams
				.flatMap((team) => team.members)
				.find((member) => member.userId === playerId());
			expect(player?.isFreshAccount).toBe(isOrganizer);
			expect(player?.friendCode).toEqual(
				isOrganizer ? expect.any(String) : null,
			);
		},
	);

	const noteViewers: Array<{
		viewer: string;
		user: () => number | undefined;
		sentiment: "NEGATIVE" | null;
	}> = [
		{ viewer: "its author", user: organizerId, sentiment: "NEGATIVE" },
		{ viewer: "another viewer", user: playerId, sentiment: null },
		{ viewer: "a logged out viewer", user: () => undefined, sentiment: null },
	];

	test.each(
		rosterReads.flatMap((read) =>
			noteViewers.map((viewer) => ({ ...read, ...viewer })),
		),
	)(
		"$query: the sentiment of a private note is $sentiment for $viewer",
		async ({ read, user, sentiment }) => {
			const { tournamentId, teamId } = await createTournament({
				isStarted: false,
			});
			await PrivateUserNoteFactory.create({
				authorId: organizerId(),
				targetId: playerId(),
				sentiment: "NEGATIVE",
			});

			const teams = await readQuery(() => read(tournamentId, teamId), {
				user: user(),
			});

			const player = teams
				.flatMap((team) => team.members)
				.find((member) => member.userId === playerId());
			expect(player?.noteSentiment).toBe(sentiment);
		},
	);

	test.each([
		{ viewer: "the organizer", user: organizerId, isOrganizer: true },
		{ viewer: "a player", user: playerId, isOrganizer: false },
		{
			viewer: "a logged out viewer",
			user: () => undefined,
			isOrganizer: false,
		},
	])(
		"tournamentTeamPage: friend codes of the team and the opponents of its sets for $viewer: $isOrganizer",
		async ({ user, isOrganizer }) => {
			const { id, teams } = await TournamentFactory.createPlayed(
				{ authorId: organizerId(), minMembersPerTeam: 1 },
				{ teamRosters: [[playerId()], [users.id(3)]] },
			);

			const data = await readQuery(
				() => queries.tournamentTeamPage(String(id), String(teams[0].id)),
				{ user: user() },
			);

			expect(data.friendCodes).toEqual(
				isOrganizer
					? {
							[playerId()]: expect.any(String),
							[users.id(3)]: expect.any(String),
						}
					: {},
			);
		},
	);

	test("tournamentTeamList: leaves the user cards out, a pressed one loads on its own", async () => {
		const { tournamentId } = await createTournament({ isStarted: false });

		const data = await readQuery(() =>
			queries.tournamentTeamList(tournamentId, 1),
		);

		expect(data).not.toHaveProperty("userCards");
	});
});

describe("tournamentTeamPage subInviteCode", () => {
	const opponentId = () => users.id(6);

	beforeEach(async () => {
		await users.create(9);
	});

	/** Two checked in teams of a tournament, the first the player's. */
	const createTournamentWithTeams = async (startTimes?: number[]) => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
			...(startTimes ? { startTimes } : {}),
		});
		const team = await TournamentTeamFactory.create(
			{
				tournamentId,
				memberUserIds: [playerId(), users.id(3), users.id(4), users.id(5)],
			},
			{ isCheckedIn: true },
		);
		await TournamentTeamFactory.create(
			{
				tournamentId,
				memberUserIds: [opponentId(), users.id(7), users.id(8), users.id(9)],
			},
			{ isCheckedIn: true },
		);

		return { tournamentId, teamId: team.id };
	};

	const subInviteCodeOf = async (
		{ tournamentId, teamId }: { tournamentId: number; teamId: number },
		user: number | undefined,
	) => {
		const data = await readQuery(
			() => queries.tournamentTeamPage(String(tournamentId), String(teamId)),
			{ user },
		);

		return data.subInviteCode;
	};

	test.each([
		{ why: "the captain", viewerId: playerId, isShown: true },
		{ why: "a regular member", viewerId: () => users.id(3), isShown: true },
		{ why: "a player of another team", viewerId: opponentId, isShown: false },
		{ why: "the organizer", viewerId: organizerId, isShown: false },
		{ why: "a logged out viewer", viewerId: () => undefined, isShown: false },
	])(
		"$why gets it after the start: $isShown",
		async ({ viewerId, isShown }) => {
			const teams = await createTournamentWithTeams();
			await TournamentFactory.startBracket(teams.tournamentId);

			expect((await subInviteCodeOf(teams, viewerId())) !== null).toBe(isShown);
		},
	);

	test("is left out before the start, even while registration is open", async () => {
		const teams = await createTournamentWithTeams([
			dateToDatabaseTimestamp(addDays(new Date(), 7)),
		]);

		expect(await subInviteCodeOf(teams, playerId())).toBeNull();
	});
});

describe("draft tournament", () => {
	const TEAM_NAME = "Secret Squad";

	beforeEach(async () => {
		await users.create(2);
	});

	const createDraftWithTeam = async () => {
		const tournament = await TournamentFactory.create({
			authorId: organizerId(),
			isDraft: true,
		});
		const team = await TournamentTeamFactory.create({
			tournamentId: tournament.id,
			team: {
				name: TEAM_NAME,
				prefersNotToHost: 0,
				teamId: null,
			},
			memberUserIds: [playerId()],
		});

		return { tournamentId: String(tournament.id), teamId: String(team.id) };
	};

	type DraftIds = { tournamentId: string; teamId: string };
	const reads: Array<{
		query: string;
		read: (ids: DraftIds) => Promise<unknown>;
	}> = [
		{
			query: "tournamentLayout",
			read: (ids: { tournamentId: string }) =>
				queries.tournamentLayout(ids.tournamentId),
		},
		{
			query: "tournamentTeamList",
			read: (ids: { tournamentId: string }) =>
				queries.tournamentTeamList(ids.tournamentId, 1),
		},
		{
			query: "tournamentTeamPage",
			read: (ids: { tournamentId: string; teamId: string }) =>
				queries.tournamentTeamPage(ids.tournamentId, ids.teamId),
		},
	];
	// no standings before the start, so nothing to tell the team is there from
	const resultsRead: (typeof reads)[number] = {
		query: "tournamentResults",
		read: (ids: { tournamentId: string }) =>
			queries.tournamentResults(ids.tournamentId),
	};

	const nonOrganizers = [
		{ viewer: "a player", user: () => playerId() },
		{ viewer: "a logged out viewer", user: () => undefined },
	];

	test.each(
		[...reads, resultsRead].flatMap((read) =>
			nonOrganizers.map((nonOrganizer) => ({ ...read, ...nonOrganizer })),
		),
	)("$query is not found for $viewer", async ({ read, user }) => {
		const ids = await createDraftWithTeam();

		await expect(
			readQuery(() => read(ids), { user: user() }),
		).rejects.toMatchObject({ status: 404 });
	});

	test.each(reads)(
		"$query carries the team for the organizer",
		async ({ read }) => {
			const ids = await createDraftWithTeam();

			const data = await readQuery(() => read(ids), { user: organizerId() });

			expect(JSON.stringify(data)).toContain(TEAM_NAME);
		},
	);
});
