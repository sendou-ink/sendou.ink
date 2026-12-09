import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchScheduleFactory from "~/db/seed/factories/TournamentMatchScheduleFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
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
