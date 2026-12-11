import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as TournamentAuditLogRepository from "~/features/tournament/TournamentAuditLogRepository.server";
import {
	clearTournamentDataCache,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import type { stationsBoardActionSchema } from "~/features/tournament-stations/tournament-stations-schemas";
import { assertResponseErrored, wrappedAction } from "~/utils/Test";
import { action } from "./to.$id.admin.board.server";

const boardAction = wrappedAction<typeof stationsBoardActionSchema>({
	action,
});

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const staffId = () => users.id(18);

const createTournament = async ({ autoAssign = false } = {}) => {
	const tournament = await createStartedLanTournament({
		authorId: organizerId(),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
		autoAssign,
	});

	return { ...tournament, params: { id: String(tournament.tournamentId) } };
};

const addStaff = async (
	tournamentId: number,
	role: "STREAMER" | "POOL_CAPTAIN",
) => {
	await TournamentStaffFactory.create({
		tournamentId,
		userId: staffId(),
		role,
	});
	clearTournamentDataCache(tournamentId);
};

const auditLogMetadata = async (tournamentId: number) =>
	(
		await TournamentAuditLogRepository.findByTournamentId({
			tournamentId,
			type: "MATCH_STATION_CHANGED",
			limit: 10,
			offset: 0,
		})
	).map((event) => ({ actorId: event.actor?.id, ...event.metadata }));

const queuedMatches = (tournamentId: number) =>
	TournamentStationRepository.findMatchPlacementsByTournamentId(tournamentId);

describe("stations board action", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	test("puts the match on the station", async () => {
		const {
			tournamentId,
			params,
			stationIds: [stationId],
			semifinalIds: [matchId],
		} = await createTournament();

		await boardAction(
			{ _action: "MOVE_MATCH", matchId, stationId, index: 0 },
			{ user: organizerId(), params },
		);

		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId, stationId, isAutoAssigned: 0 },
		]);
	});

	test("keeps the match in waiting when no station is given", async () => {
		const {
			tournamentId,
			params,
			stationIds: [stationId],
			semifinalIds: [matchId],
		} = await createTournament();
		await boardAction(
			{ _action: "MOVE_MATCH", matchId, stationId, index: 0 },
			{ user: organizerId(), params },
		);

		await boardAction(
			{ _action: "MOVE_MATCH", matchId, index: 0 },
			{ user: organizerId(), params },
		);

		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId, stationId: null, isAutoAssigned: 0 },
		]);
	});

	test("puts the other playable match on the free station when auto-assigning", async () => {
		const {
			tournamentId,
			params,
			stationIds: [firstStationId, secondStationId],
			semifinalIds: [first, second],
		} = await createTournament({ autoAssign: true });

		await boardAction(
			{
				_action: "MOVE_MATCH",
				matchId: second,
				stationId: firstStationId,
				index: 0,
			},
			{ user: organizerId(), params },
		);

		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId: second, stationId: firstStationId, isAutoAssigned: 0 },
			{ matchId: first, stationId: secondStationId, isAutoAssigned: 1 },
		]);
	});

	test("leaves a match moved to waiting there when auto-assigning", async () => {
		const {
			tournamentId,
			params,
			stationIds: [firstStationId],
			semifinalIds: [first, second],
		} = await createTournament({ autoAssign: true });

		await boardAction(
			{ _action: "MOVE_MATCH", matchId: first, index: 0 },
			{ user: organizerId(), params },
		);

		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId: first, stationId: null, isAutoAssigned: 0 },
			{ matchId: second, stationId: firstStationId, isAutoAssigned: 1 },
		]);
	});

	test("logs a change of station to the audit log", async () => {
		const {
			tournamentId,
			params,
			stationIds: [stationId],
			semifinalIds: [matchId],
		} = await createTournament();
		await boardAction(
			{ _action: "MOVE_MATCH", matchId, stationId, index: 0 },
			{ user: organizerId(), params },
		);
		await boardAction(
			{ _action: "MOVE_MATCH", matchId, index: 0 },
			{ user: organizerId(), params },
		);

		expect(await auditLogMetadata(tournamentId)).toEqual([
			{
				actorId: organizerId(),
				matchName: "Semis 1",
				fromStationName: "Station 1",
				toStationName: null,
			},
			{
				actorId: organizerId(),
				matchName: "Semis 1",
				fromStationName: null,
				toStationName: "Station 1",
			},
		]);
	});

	test("doesn't log reordering a station's queue", async () => {
		const {
			tournamentId,
			params,
			stationIds: [stationId],
			semifinalIds: [first, second],
		} = await createTournament();
		await TournamentMatchStationFactory.create({ matchId: first, stationId });
		await TournamentMatchStationFactory.create({ matchId: second, stationId });

		await boardAction(
			{ _action: "MOVE_MATCH", matchId: second, stationId, index: 0 },
			{ user: organizerId(), params },
		);

		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId: second, stationId, isAutoAssigned: 0 },
			{ matchId: first, stationId, isAutoAssigned: 0 },
		]);
		expect(await auditLogMetadata(tournamentId)).toEqual([]);
	});

	test("lets a streamer move matches", async () => {
		const {
			tournamentId,
			params,
			stationIds: [stationId],
			semifinalIds: [matchId],
		} = await createTournament();
		await addStaff(tournamentId, "STREAMER");

		await boardAction(
			{ _action: "MOVE_MATCH", matchId, stationId, index: 0 },
			{ user: staffId(), params },
		);

		expect(await queuedMatches(tournamentId)).toHaveLength(1);
	});

	test("rejects a pool captain", async () => {
		const {
			tournamentId,
			params,
			stationIds: [stationId],
			semifinalIds: [matchId],
		} = await createTournament();
		await addStaff(tournamentId, "POOL_CAPTAIN");

		const res = await boardAction(
			{ _action: "MOVE_MATCH", matchId, stationId, index: 0 },
			{ user: staffId(), params },
		);

		assertResponseErrored(
			res,
			"Only organizers and streamers can move matches",
		);
		expect(await queuedMatches(tournamentId)).toEqual([]);
	});

	test("rejects another tournament's station", async () => {
		const {
			params,
			semifinalIds: [matchId],
		} = await createTournament();
		const {
			tournamentId: otherTournamentId,
			stationIds: [otherStationId],
		} = await createTournament();

		const res = await boardAction(
			{ _action: "MOVE_MATCH", matchId, stationId: otherStationId, index: 0 },
			{ user: organizerId(), params },
		);

		assertResponseErrored(res, "Unknown station");
		expect(await queuedMatches(otherTournamentId)).toEqual([]);
	});

	test("rejects a finished match", async () => {
		const {
			tournamentId,
			params,
			stationIds: [stationId],
			semifinalIds: [matchId],
		} = await createTournament();
		await TournamentFactory.playMatches(tournamentId, { matchIds: [matchId] });

		const res = await boardAction(
			{ _action: "MOVE_MATCH", matchId, stationId, index: 0 },
			{ user: organizerId(), params },
		);

		assertResponseErrored(res, "Match not found or already finished");
	});
});

describe("stations board action, stream station", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	/** "Main stage" is the stream station of `lan_cast`, "Station 2" a regular one. */
	const createStreamTournament = async () => {
		const tournament = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
			stationNames: ["Main stage", "Station 2"],
			autoAssign: false,
			streamAccount: "lan_cast",
		});

		return { ...tournament, params: { id: String(tournament.tournamentId) } };
	};

	const streamQueueMatchIds = async (tournamentId: number) =>
		(await tournamentFromDB(tournamentId)).ctx.streamQueue.map(
			(entry) => entry.matchId,
		);

	test("a match dragged onto the stream station joins its channel's stream queue at the index", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId, stationId],
			semifinalIds: [first, second],
			finalId,
		} = await createStreamTournament();
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: "lan_cast",
		});
		await TournamentMatchStationFactory.create({ matchId: second, stationId });

		await boardAction(
			{
				_action: "MOVE_MATCH",
				matchId: second,
				stationId: streamStationId,
				index: 1,
			},
			{ user: organizerId(), params },
		);

		expect(await streamQueueMatchIds(tournamentId)).toEqual([
			first,
			second,
			finalId,
		]);
		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId: first, stationId: streamStationId, isAutoAssigned: 0 },
			{ matchId: second, stationId: streamStationId, isAutoAssigned: 0 },
			{ matchId: finalId, stationId: streamStationId, isAutoAssigned: 0 },
		]);
		expect(await auditLogMetadata(tournamentId)).toEqual([
			{
				actorId: organizerId(),
				matchName: "Semis 2",
				fromStationName: "Station 2",
				toStationName: "Main stage",
			},
		]);
	});

	test("reordering the stream station reorders its channel's stream queue", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId],
			semifinalIds: [first, second],
			finalId,
		} = await createStreamTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});
		for (const matchId of [second, finalId]) {
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId,
				twitchAccount: "lan_cast",
			});
		}

		await boardAction(
			{
				_action: "MOVE_MATCH",
				matchId: finalId,
				stationId: streamStationId,
				index: 1,
			},
			{ user: organizerId(), params },
		);

		expect(await streamQueueMatchIds(tournamentId)).toEqual([
			first,
			finalId,
			second,
		]);
		expect(await auditLogMetadata(tournamentId)).toEqual([]);
	});

	test("a match dragged off the stream station leaves its channel's stream queue", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId, stationId],
			semifinalIds: [first, second],
		} = await createStreamTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: second,
			twitchAccount: "lan_cast",
		});

		await boardAction(
			{ _action: "MOVE_MATCH", matchId: second, stationId, index: 0 },
			{ user: organizerId(), params },
		);

		expect(await streamQueueMatchIds(tournamentId)).toEqual([first]);
		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId: second, stationId, isAutoAssigned: 0 },
			{ matchId: first, stationId: streamStationId, isAutoAssigned: 0 },
		]);
		expect(await auditLogMetadata(tournamentId)).toMatchObject([
			{ fromStationName: "Main stage", toStationName: "Station 2" },
		]);
	});

	test("the match the stream station is playing leaves it only once the move is confirmed, the next one going on stream", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId, stationId],
			semifinalIds: [first, second],
		} = await createStreamTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: second,
			twitchAccount: "lan_cast",
		});
		const move = { _action: "MOVE_MATCH", matchId: first, index: 0 } as const;

		for (const destination of [{ stationId }, {}]) {
			const res = await boardAction(
				{ ...move, ...destination },
				{ user: organizerId(), params },
			);

			assertResponseErrored(res, "confirm taking it off");
		}
		expect(await streamQueueMatchIds(tournamentId)).toEqual([first, second]);

		await boardAction(
			{ ...move, stationId, isConfirmed: true },
			{ user: organizerId(), params },
		);

		expect(
			(await tournamentFromDB(tournamentId)).ctx.streamQueue,
		).toMatchObject([{ matchId: second, isOnStream: true }]);
		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 0 },
			{ matchId: second, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});

	test("the match the stream station is playing before it is on stream needs the confirmation too", async () => {
		const {
			tournamentId,
			params,
			stationIds: [, stationId],
			semifinalIds: [first],
		} = await createStreamTournament();
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});

		const res = await boardAction(
			{ _action: "MOVE_MATCH", matchId: first, stationId, index: 0 },
			{ user: organizerId(), params },
		);

		assertResponseErrored(res, "confirm taking it off");
		expect(await streamQueueMatchIds(tournamentId)).toEqual([first]);
	});

	test("a match flagged in the stream queue is queued for its current teams when dragged onto the stream station", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId],
			semifinalIds: [first, second],
		} = await createStreamTournament();
		const secondMatch = (
			await tournamentFromDB(tournamentId)
		).brackets[0].data.match.find((match) => match.id === second)!;
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
			queuedTeamIds: [secondMatch.opponent1!.id!, secondMatch.opponent2!.id!],
		});
		expect(await queuedMatches(tournamentId)).toEqual([]);

		await boardAction(
			{
				_action: "MOVE_MATCH",
				matchId: first,
				stationId: streamStationId,
				index: 0,
			},
			{ user: organizerId(), params },
		);

		expect(
			(await tournamentFromDB(tournamentId)).ctx.streamQueue,
		).toMatchObject([{ matchId: first, isOnStream: true, status: "PLAYABLE" }]);
		expect(await queuedMatches(tournamentId)).toEqual([
			{ matchId: first, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});

	test("rejects dragging a match on stream on another channel onto the stream station", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId],
			semifinalIds: [first],
		} = await createStreamTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "other_cast",
		});

		const res = await boardAction(
			{
				_action: "MOVE_MATCH",
				matchId: first,
				stationId: streamStationId,
				index: 0,
			},
			{ user: organizerId(), params },
		);

		assertResponseErrored(res, "on stream on another channel");
		expect(
			(await tournamentFromDB(tournamentId)).ctx.streamQueue,
		).toMatchObject([
			{ account: "other_cast", matchId: first, isOnStream: true },
		]);
	});

	test("a match queued on another channel dragged onto the stream station moves to its channel's queue", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId],
			semifinalIds: [first],
		} = await createStreamTournament();
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "other_cast",
		});

		await boardAction(
			{
				_action: "MOVE_MATCH",
				matchId: first,
				stationId: streamStationId,
				index: 0,
			},
			{ user: organizerId(), params },
		);

		expect(
			(await tournamentFromDB(tournamentId)).ctx.streamQueue,
		).toMatchObject([{ account: "lan_cast", matchId: first }]);
	});
});
