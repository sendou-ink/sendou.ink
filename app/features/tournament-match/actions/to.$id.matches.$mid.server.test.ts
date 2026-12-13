import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchScheduleFactory from "~/db/seed/factories/TournamentMatchScheduleFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentMatchToRequestFactory from "~/db/seed/factories/TournamentMatchToRequestFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import type { sendChatMessageSchema } from "~/features/chat/chat-schemas";
import { action as sendChatMessageAction } from "~/features/chat/routes/api.chat.rooms.$id.messages";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import type { matchSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import {
	CAST_ACCOUNT,
	createStartedTournament,
} from "~/features/tournament-stream-queue/tests/fixtures";
import { databaseTimestampNow } from "~/utils/dates";
import { assertResponseErrored, wrappedAction } from "~/utils/Test";
import { action } from "./to.$id.matches.$mid.server";

const matchAction = wrappedAction<typeof matchSchema>({ action });
const sendChatMessage = wrappedAction<typeof sendChatMessageSchema>({
	action: sendChatMessageAction,
	isJsonSubmission: true,
});

const users = UserFactory.pool();
const organizerId = () => users.id(1);

const DAY_SECONDS = 24 * 60 * 60;
const UNPLAYABLE_SET_ERROR =
	"Set can't be played before a time is agreed and its round is playable";

describe("Match action REPORT_SCORE", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("puts the next playable match on the station the finished set freed", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [first, second],
		} = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Main stage"],
		});
		await TournamentMatchStationFactory.create({ matchId: first, stationId });
		const winnerTeamId = (
			await tournamentFromDB(tournamentId)
		).brackets[0].data.match.find((match) => match.id === first)?.opponent1?.id;
		if (!winnerTeamId) throw new Error("Semifinal has no team");

		for (const position of [0, 1]) {
			await matchAction(
				{ _action: "REPORT_SCORE", winnerTeamId, position },
				{
					user: organizerId(),
					params: { id: String(tournamentId), mid: String(first) },
				},
			);
		}

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 0 },
			{ matchId: second, stationId, isAutoAssigned: 1 },
		]);
	});
});

describe("Match action REPORT_SCORE on a stream station", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("puts the next match of the stream queue on stream once the on-stream match is over", async () => {
		const {
			tournamentId,
			stationIds: [streamStationId],
			semifinalIds: [first, second],
		} = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Main stage"],
			streamAccount: CAST_ACCOUNT,
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: CAST_ACCOUNT,
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: second,
			twitchAccount: CAST_ACCOUNT,
		});
		const winnerTeamId = (
			await tournamentFromDB(tournamentId)
		).brackets[0].data.match.find((match) => match.id === first)?.opponent1?.id;
		if (!winnerTeamId) throw new Error("Semifinal has no team");
		const onStream = async () =>
			(await tournamentFromDB(tournamentId)).ctx.streamQueue.flatMap((entry) =>
				entry.isOnStream ? [entry.matchId] : [],
			);
		const report = (position: number) =>
			matchAction(
				{ _action: "REPORT_SCORE", winnerTeamId, position },
				{
					user: organizerId(),
					params: { id: String(tournamentId), mid: String(first) },
				},
			);

		await report(0);

		expect(await onStream()).toEqual([first]);

		await report(1);

		expect(await onStream()).toEqual([second]);
		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: second, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});
});

describe("Match action REOPEN_MATCH on a stream station", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("puts the reopened match back in front of the stream queue the station has moved on from", async () => {
		const {
			tournamentId,
			semifinalIds: [first, second],
			finalId,
		} = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Main stage", "Station 2"],
			streamAccount: CAST_ACCOUNT,
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: CAST_ACCOUNT,
		});
		for (const matchId of [finalId, second]) {
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId,
				twitchAccount: CAST_ACCOUNT,
			});
		}
		const winnerTeamId = (
			await tournamentFromDB(tournamentId)
		).brackets[0].data.match.find((match) => match.id === first)?.opponent1?.id;
		if (!winnerTeamId) throw new Error("Semifinal has no team");
		const firstParams = { id: String(tournamentId), mid: String(first) };
		const streamQueue = async () =>
			(await tournamentFromDB(tournamentId)).ctx.streamQueue.map((entry) => ({
				matchId: entry.matchId,
				isOnStream: entry.isOnStream,
			}));
		for (const position of [0, 1]) {
			await matchAction(
				{ _action: "REPORT_SCORE", winnerTeamId, position },
				{ user: organizerId(), params: firstParams },
			);
		}
		expect(await streamQueue()).toEqual([
			{ matchId: finalId, isOnStream: false },
			{ matchId: second, isOnStream: true },
		]);

		await matchAction(
			{ _action: "REOPEN_MATCH" },
			{ user: organizerId(), params: firstParams },
		);

		expect(await streamQueue()).toEqual([
			{ matchId: first, isOnStream: false },
			{ matchId: finalId, isOnStream: false },
			{ matchId: second, isOnStream: true },
		]);
	});
});

describe("Match actions on a league set", () => {
	const reporterId = () => users.id(2);

	beforeEach(async () => {
		await users.create(9);
	});

	/** A league set between two teams, `reporterId` on team one; its round playable from `isPlayableAt`. */
	const startLeagueSet = async ({
		isPlayableAt = null,
		scheduledAt = null,
	}: {
		isPlayableAt?: number | null;
		scheduledAt?: number | null;
	}) => {
		const league = await TournamentFactory.create(
			{ authorId: organizerId() },
			{ isLeague: true },
		);
		const teamOne = users.ids().slice(1, 5);
		const teamTwo = users.ids().slice(5, 9);
		const { id: winnerTeamId } = await TournamentTeamFactory.create(
			{ tournamentId: league.id, memberUserIds: teamOne },
			{ isCheckedIn: true },
		);
		await TournamentTeamFactory.create(
			{ tournamentId: league.id, memberUserIds: teamTwo },
			{ isCheckedIn: true },
		);
		const [match] = await TournamentFactory.startBracket(league.id, {
			isPlayableAt: () => isPlayableAt,
		});
		if (scheduledAt !== null) {
			await TournamentMatchScheduleFactory.schedule({
				matchId: match.id,
				scheduledAt,
			});
		}

		return {
			matchId: match.id,
			winnerTeamId,
			params: { id: String(league.id), mid: String(match.id) },
		};
	};

	test.each([
		{ why: "no agreed time", isPlayableAt: null, scheduledAt: null },
		{
			why: "an agreed time before the round is playable",
			isPlayableAt: databaseTimestampNow() + 3 * DAY_SECONDS,
			scheduledAt: databaseTimestampNow() + 4 * DAY_SECONDS,
		},
	])("rejects a report on a set with $why", async (set) => {
		const { matchId, winnerTeamId, params } = await startLeagueSet(set);

		const response = await matchAction(
			{ _action: "REPORT_SCORE", winnerTeamId, position: 0 },
			{ user: reporterId(), params },
		);

		assertResponseErrored(response, UNPLAYABLE_SET_ERROR);
		expect(
			await TournamentMatchRepository.findResultsByMatchId(matchId),
		).toEqual([]);
	});

	test("records a report on a set with an agreed time in a playable round", async () => {
		const { matchId, winnerTeamId, params } = await startLeagueSet({
			scheduledAt: databaseTimestampNow() + DAY_SECONDS,
		});

		await matchAction(
			{ _action: "REPORT_SCORE", winnerTeamId, position: 0 },
			{ user: reporterId(), params },
		);

		expect(
			await TournamentMatchRepository.findResultsByMatchId(matchId),
		).toHaveLength(1);
	});

	test("rejects a pick/ban on a set with no agreed time", async () => {
		const { params } = await startLeagueSet({});

		const response = await matchAction(
			{ _action: "BAN_PICK", pickBanEventCount: 0, mapListIndex: 0 },
			{ user: reporterId(), params },
		);

		assertResponseErrored(response, UNPLAYABLE_SET_ERROR);
	});
});

describe("Match action REOPEN_MATCH", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("queues the reopened match behind the one played on its station now", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [first, second],
		} = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Main stage"],
			autoAssign: false,
		});
		await TournamentMatchStationFactory.create({ matchId: first, stationId });
		await TournamentMatchStationFactory.create({ matchId: second, stationId });
		const winnerTeamId = (
			await tournamentFromDB(tournamentId)
		).brackets[0].data.match.find((match) => match.id === first)?.opponent1?.id;
		if (!winnerTeamId) throw new Error("Semifinal has no team");
		const firstParams = { id: String(tournamentId), mid: String(first) };

		for (const position of [0, 1]) {
			await matchAction(
				{ _action: "REPORT_SCORE", winnerTeamId, position },
				{ user: organizerId(), params: firstParams },
			);
		}
		await matchAction(
			{ _action: "REOPEN_MATCH" },
			{ user: organizerId(), params: firstParams },
		);

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: second, stationId, isAutoAssigned: 0 },
			{ matchId: first, stationId, isAutoAssigned: 0 },
		]);
	});

	test("a held stream queue entry doesn't hold its match once the match has other teams", async () => {
		const {
			tournamentId,
			semifinalIds: [first],
			finalId,
		} = await createStartedTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids().slice(1), 4),
		});
		const firstSemifinal = () =>
			tournamentFromDB(tournamentId).then(
				(tournament) =>
					tournament.brackets[0].data.match.find(
						(match) => match.id === first,
					)!,
			);
		await TournamentFactory.playMatches(tournamentId);
		const { opponent1, opponent2, winnerSide } = await firstSemifinal();
		const loserTeamId =
			winnerSide === "opponent1" ? opponent2?.id : opponent1?.id;
		if (!loserTeamId) throw new Error("Semifinal has no loser");
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: CAST_ACCOUNT,
			isHeld: true,
		});
		const firstParams = { id: String(tournamentId), mid: String(first) };

		await matchAction(
			{ _action: "REOPEN_MATCH" },
			{ user: organizerId(), params: firstParams },
		);
		for (const position of [1, 2]) {
			await matchAction(
				{ _action: "REPORT_SCORE", winnerTeamId: loserTeamId, position },
				{ user: organizerId(), params: firstParams },
			);
		}

		const after = await tournamentFromDB(tournamentId);
		expect(after.streamQueueEntryByMatchId(finalId)).toMatchObject({
			isHeld: true,
			status: "FLAGGED",
		});
		expect(after.matchStatusById(finalId)).toBe("STARTED");
		expect(after.isMatchHeldForCast(finalId)).toBe(false);
	});
});

describe("Match actions REQUEST_TO and CLEAR_TO_REQUEST", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	/** A started single elimination bracket of four teams, the helpdesk on unless `helpdesk` is false; its first semifinal. */
	const startTournament = async ({ helpdesk = true } = {}) => {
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
		const match = await TournamentMatchRepository.findMatchById(matchId);
		const memberOf = (ofTeam: boolean) =>
			match!.players.find(
				(player) => (player.tournamentTeamId === teamId) === ofTeam,
			)!.id;
		const playingUserIds = match!.players.map((player) => player.id);

		return {
			matchId,
			teamId,
			params: { id: String(tournament.id), mid: String(matchId) },
			memberId: memberOf(true),
			opponentId: memberOf(false),
			outsiderId: users
				.ids()
				.slice(1)
				.find((userId) => !playingUserIds.includes(userId))!,
		};
	};

	const openRequest = (matchId: number) =>
		TournamentMatchRepository.findOpenToRequestByMatchId(matchId);

	test("opens a request for the team of the member asking", async () => {
		const { matchId, teamId, params, memberId } = await startTournament();

		await matchAction({ _action: "REQUEST_TO" }, { user: memberId, params });

		expect(await openRequest(matchId)).toMatchObject({
			tournamentTeamId: teamId,
			requestedByUserId: memberId,
		});
	});

	test("keeps the first request when the other team asks too", async () => {
		const { matchId, teamId, params, memberId, opponentId } =
			await startTournament();

		await matchAction({ _action: "REQUEST_TO" }, { user: memberId, params });
		const response = await matchAction(
			{ _action: "REQUEST_TO" },
			{ user: opponentId, params },
		);

		expect(response).toBeNull();
		expect(await openRequest(matchId)).toMatchObject({
			tournamentTeamId: teamId,
		});
	});

	test("refuses a request from someone not playing in the match", async () => {
		const { matchId, params, outsiderId } = await startTournament();

		const response = await matchAction(
			{ _action: "REQUEST_TO" },
			{ user: outsiderId, params },
		);

		assertResponseErrored(response, "Can't request a TO");
		expect(await openRequest(matchId)).toBeUndefined();
	});

	test("refuses a request while the tournament's helpdesk is off", async () => {
		const { matchId, params, memberId } = await startTournament({
			helpdesk: false,
		});

		const response = await matchAction(
			{ _action: "REQUEST_TO" },
			{ user: memberId, params },
		);

		assertResponseErrored(response, "Can't request a TO");
		expect(await openRequest(matchId)).toBeUndefined();
	});

	test.each([
		{ why: "the requesting team", clearer: "member" as const },
		{ why: "the other team", clearer: "opponent" as const },
	])("refuses clearing the request by $why", async ({ clearer }) => {
		const { matchId, teamId, params, memberId, opponentId } =
			await startTournament();
		await TournamentMatchToRequestFactory.create({
			matchId,
			tournamentTeamId: teamId,
			requestedByUserId: memberId,
		});

		const response = await matchAction(
			{ _action: "CLEAR_TO_REQUEST" },
			{ user: clearer === "member" ? memberId : opponentId, params },
		);

		assertResponseErrored(response, "Not an organizer");
		expect(await openRequest(matchId)).toBeDefined();
	});

	test("clears the request by an organizer", async () => {
		const { matchId, teamId, params, memberId } = await startTournament();
		await TournamentMatchToRequestFactory.create({
			matchId,
			tournamentTeamId: teamId,
			requestedByUserId: memberId,
		});

		await matchAction(
			{ _action: "CLEAR_TO_REQUEST" },
			{ user: organizerId(), params },
		);

		expect(await openRequest(matchId)).toBeUndefined();
	});

	test.each([
		{
			why: "an organizer's message closes it, recording them as the one who took it",
			writer: "organizer" as const,
		},
		{ why: "a player's message leaves it open", writer: "player" as const },
	])("in the match chat $why", async ({ writer }) => {
		const { matchId, teamId, memberId, opponentId } = await startTournament();
		await TournamentMatchToRequestFactory.create({
			matchId,
			tournamentTeamId: teamId,
			requestedByUserId: memberId,
		});
		const { chatRoomId } = (await TournamentMatchRepository.findMatchById(
			matchId,
		))!;
		const writerId = writer === "organizer" ? organizerId() : opponentId;

		await sendChatMessage(
			{ publicId: "aaaaaaaaaa", contents: "on my way" },
			{ user: writerId, params: { id: String(chatRoomId) } },
		);

		const open = await openRequest(matchId);
		if (writer === "organizer") {
			expect(open).toBeUndefined();
			expect(
				await db
					.selectFrom("TournamentMatchToRequest")
					.select("clearedByUserId")
					.where("matchId", "=", matchId)
					.executeTakeFirst(),
			).toEqual({ clearedByUserId: organizerId() });
		} else {
			expect(open).toBeDefined();
		}
	});

	test("keeps the request open when the set ends, for an organizer to answer", async () => {
		const { matchId, teamId, params, memberId } = await startTournament();
		await TournamentMatchToRequestFactory.create({
			matchId,
			tournamentTeamId: teamId,
			requestedByUserId: memberId,
		});

		for (const position of [0, 1]) {
			await matchAction(
				{ _action: "REPORT_SCORE", winnerTeamId: teamId, position },
				{ user: organizerId(), params },
			);
		}

		expect(await openRequest(matchId)).toBeDefined();
	});

	test("opens a request on a finished set", async () => {
		const { matchId, teamId, params, opponentId } = await startTournament();
		for (const position of [0, 1]) {
			await matchAction(
				{ _action: "REPORT_SCORE", winnerTeamId: teamId, position },
				{ user: organizerId(), params },
			);
		}

		await matchAction({ _action: "REQUEST_TO" }, { user: opponentId, params });

		expect(await openRequest(matchId)).toBeDefined();
	});

	test("clears the request of a match a reopened previous set takes a team back out of", async () => {
		const { params } = await startTournament();
		const tournamentId = Number(params.id);
		const [semifinal] = await TournamentFactory.playMatches(tournamentId);
		const final = await TournamentFactory.firstPlayableMatch(tournamentId);
		const finalMemberId = (await TournamentMatchRepository.findMatchById(
			final.matchId,
		))!.players.find((player) => player.tournamentTeamId === final.teamId)!.id;
		await TournamentMatchToRequestFactory.create({
			matchId: final.matchId,
			tournamentTeamId: final.teamId,
			requestedByUserId: finalMemberId,
		});

		await matchAction(
			{ _action: "REOPEN_MATCH" },
			{
				user: organizerId(),
				params: { id: params.id, mid: String(semifinal.id) },
			},
		);

		expect(await openRequest(final.matchId)).toBeUndefined();
	});

	test("keeps the request open while the set goes on", async () => {
		const { matchId, teamId, params, memberId } = await startTournament();
		await TournamentMatchToRequestFactory.create({
			matchId,
			tournamentTeamId: teamId,
			requestedByUserId: memberId,
		});

		await matchAction(
			{ _action: "REPORT_SCORE", winnerTeamId: teamId, position: 0 },
			{ user: organizerId(), params },
		);

		expect(await openRequest(matchId)).toBeDefined();
	});
});
