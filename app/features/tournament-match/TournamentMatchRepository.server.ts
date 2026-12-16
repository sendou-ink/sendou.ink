import { type Insertable, type NotNull, sql, type Transaction } from "kysely";
import { precompileSelect } from "~/db/precompiled-select";
import { db } from "~/db/sql";
import type { DB } from "~/db/tables";
import type { TournamentRoundMaps } from "~/db/tables-json";
import { actorId } from "~/features/auth/core/user.server";
import type { Side } from "~/features/tournament-bracket/core/engine/types";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { databaseTimestampNow } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	commonUserJsonObject,
	commonUserSelect,
	jsonArrayFrom,
	tournamentLogoWithDefault,
} from "~/utils/kysely.server";
import { toDBBoolean } from "~/utils/sql";
import type { Unwrapped } from "~/utils/types";

const opponentOneId = sql<number>`"TournamentMatch"."opponentOne" ->> '$.id'`;
const opponentTwoId = sql<number>`"TournamentMatch"."opponentTwo" ->> '$.id'`;
const opponentOneScore = sql<
	number | null
>`"TournamentMatch"."opponentOne" ->> '$.score'`;
const opponentTwoScore = sql<
	number | null
>`"TournamentMatch"."opponentTwo" ->> '$.score'`;

/** Matches owning the given chat rooms, with the tournament they belong to. */
export async function findAllByChatRoomIds(chatRoomIds: number[]) {
	if (chatRoomIds.length === 0) return [];

	return db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentStage.tournamentId",
		)
		.select((eb) => [
			"TournamentMatch.id",
			"TournamentMatch.chatRoomId",
			"TournamentMatch.opponentOne",
			"TournamentMatch.opponentTwo",
			"TournamentStage.tournamentId",
			"CalendarEvent.name as tournamentName",
			tournamentLogoWithDefault(eb).as("logoUrl"),
		])
		.where("TournamentMatch.chatRoomId", "in", chatRoomIds)
		.$narrowType<{ chatRoomId: NotNull }>()
		.execute();
}

export type FindMatchById = NonNullable<Unwrapped<typeof findMatchById>>;
export function findMatchById(id: number) {
	return db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.innerJoin(
			"TournamentRound",
			"TournamentRound.id",
			"TournamentMatch.roundId",
		)
		.innerJoin("Tournament", "Tournament.id", "TournamentStage.tournamentId")
		.select(({ eb }) => [
			"TournamentMatch.id",
			"TournamentMatch.groupId",
			"TournamentMatch.opponentOne",
			"TournamentMatch.opponentTwo",
			"TournamentMatch.winnerSide",
			"TournamentMatch.chatRoomId",
			"TournamentMatch.startedAt",
			"TournamentMatch.scheduledAt",
			"TournamentMatch.scheduleSetByOrganizer",
			"TournamentMatch.noScreen",
			"Tournament.mapPickingStyle",
			"TournamentRound.id as roundId",
			"TournamentRound.maps as roundMaps",
			"TournamentRound.isPlayableAt as roundIsPlayableAt",
			"Tournament.id as tournamentId",
			jsonArrayFrom(
				eb
					.selectFrom("TournamentTeamMember")
					.innerJoin("User", "User.id", "TournamentTeamMember.userId")
					.select((memberEb) => [
						...commonUserSelect(memberEb, { inTournament: true }),
						"TournamentTeamMember.tournamentTeamId",
					])
					.where(({ or, eb: innerEb }) =>
						or([
							innerEb(
								"TournamentTeamMember.tournamentTeamId",
								"=",
								opponentOneId,
							),
							innerEb(
								"TournamentTeamMember.tournamentTeamId",
								"=",
								opponentTwoId,
							),
						]),
					),
			).as("players"),
		])
		.where("TournamentMatch.id", "=", id)
		.executeTakeFirst();
}

/** Whether Splattercolor Screen is banned in each of the matches, keyed by match id. Matches not started yet are left out. */
export async function findNoScreenByIds(matchIds: number[]) {
	if (matchIds.length === 0) return new Map<number, boolean>();

	const rows = await db
		.selectFrom("TournamentMatch")
		.select(["TournamentMatch.id", "TournamentMatch.noScreen"])
		.where("TournamentMatch.id", "in", matchIds)
		.where("TournamentMatch.noScreen", "is not", null)
		.execute();

	return new Map(rows.map((row) => [row.id, Boolean(row.noScreen)]));
}

export function findResultById(id: number) {
	return db
		.selectFrom("TournamentMatchGameResult")
		.select([
			"TournamentMatchGameResult.id",
			"TournamentMatchGameResult.matchId",
			"TournamentMatchGameResult.ko",
			"TournamentMatchGameResult.winnerTeamId",
		])
		.where("TournamentMatchGameResult.id", "=", id)
		.executeTakeFirst();
}

export function findResultsByMatchId(matchId: number) {
	return db
		.selectFrom("TournamentMatchGameResult")
		.select(({ eb }) => [
			"TournamentMatchGameResult.id",
			"TournamentMatchGameResult.winnerTeamId",
			"TournamentMatchGameResult.stageId",
			"TournamentMatchGameResult.mode",
			"TournamentMatchGameResult.source",
			"TournamentMatchGameResult.createdAt",
			"TournamentMatchGameResult.ko",
			jsonArrayFrom(
				eb
					.selectFrom("TournamentMatchGameResultParticipant")
					.select([
						"TournamentMatchGameResultParticipant.tournamentTeamId",
						"TournamentMatchGameResultParticipant.userId",
					])
					.whereRef(
						"TournamentMatchGameResultParticipant.matchGameResultId",
						"=",
						"TournamentMatchGameResult.id",
					),
			).as("participants"),
		])
		.where("TournamentMatchGameResult.matchId", "=", matchId)
		.orderBy("TournamentMatchGameResult.number", "asc")
		.execute();
}

/** Inserts a single game result, returning the id it was given. */
export function insertResult(
	args: Insertable<DB["TournamentMatchGameResult"]>,
	trx?: Transaction<DB>,
) {
	return (trx ?? db)
		.insertInto("TournamentMatchGameResult")
		.values(args)
		.returning("id")
		.executeTakeFirstOrThrow();
}

/** Updates the KO status of a single game result. */
export function updateResultKo(
	args: { id: number; ko: boolean },
	trx?: Transaction<DB>,
) {
	return (trx ?? db)
		.updateTable("TournamentMatchGameResult")
		.set({ ko: toDBBoolean(args.ko) })
		.where("TournamentMatchGameResult.id", "=", args.id)
		.execute();
}

/** Sets the players who participated in a game result, replacing any existing ones. */
export async function setParticipants(
	args: {
		resultId: number;
		participants: Array<
			Pick<
				Insertable<DB["TournamentMatchGameResultParticipant"]>,
				"userId" | "tournamentTeamId"
			>
		>;
	},
	trx: Transaction<DB>,
) {
	await trx
		.deleteFrom("TournamentMatchGameResultParticipant")
		.where(
			"TournamentMatchGameResultParticipant.matchGameResultId",
			"=",
			args.resultId,
		)
		.execute();

	await trx
		.insertInto("TournamentMatchGameResultParticipant")
		.values(
			args.participants.map((participant) => ({
				...participant,
				matchGameResultId: args.resultId,
			})),
		)
		.execute();
}

/** Deletes a single game result by its id. */
export function deleteResultById(id: number, trx?: Transaction<DB>) {
	return (trx ?? db)
		.deleteFrom("TournamentMatchGameResult")
		.where("TournamentMatchGameResult.id", "=", id)
		.execute();
}

/** Deletes all pick/ban events belonging to a match. */
export function deletePickBanEventsByMatchId(
	matchId: number,
	trx?: Transaction<DB>,
) {
	return (trx ?? db)
		.deleteFrom("TournamentMatchPickBanEvent")
		.where("TournamentMatchPickBanEvent.matchId", "=", matchId)
		.execute();
}

/** Deletes a single pick/ban event by its match and event number. */
export function deletePickBanEvent(
	args: { matchId: number; number: number },
	trx?: Transaction<DB>,
) {
	return (trx ?? db)
		.deleteFrom("TournamentMatchPickBanEvent")
		.where("TournamentMatchPickBanEvent.matchId", "=", args.matchId)
		.where("TournamentMatchPickBanEvent.number", "=", args.number)
		.execute();
}

interface AllMatchResultOpponent {
	id: number;
	score: number;
	droppedOut: boolean;
	activeRosterUserIds: number[] | null;
	memberUserIds: number[];
}
export interface AllMatchResult {
	opponentOne: AllMatchResultOpponent;
	opponentTwo: AllMatchResultOpponent;
	winnerSide: Side;
	roundMaps: TournamentRoundMaps;
	maps: Array<{
		stageId: StageId;
		mode: ModeShort;
		winnerTeamId: number;
		participants: Array<{
			// nullable in the DB, but always a number for new tournaments
			tournamentTeamId: number;
			userId: number;
		}>;
	}>;
}

export async function findAllResultsByTournamentId(
	tournamentId: number,
): Promise<AllMatchResult[]> {
	const rows = await db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.innerJoin(
			"TournamentRound",
			"TournamentRound.id",
			"TournamentMatch.roundId",
		)
		.innerJoin("TournamentTeam as Team1", (join) =>
			join.on((eb) => eb(opponentOneId, "=", eb.ref("Team1.id"))),
		)
		.innerJoin("TournamentTeam as Team2", (join) =>
			join.on((eb) => eb(opponentTwoId, "=", eb.ref("Team2.id"))),
		)
		.select(({ eb }) => [
			opponentOneId.as("opponentOneId"),
			opponentTwoId.as("opponentTwoId"),
			sql<number>`"TournamentMatch"."opponentOne" ->> '$.score'`.as(
				"opponentOneScore",
			),
			sql<number>`"TournamentMatch"."opponentTwo" ->> '$.score'`.as(
				"opponentTwoScore",
			),
			"TournamentMatch.winnerSide",
			"TournamentRound.maps as roundMaps",
			"Team1.droppedOut as opponentOneDroppedOut",
			"Team2.droppedOut as opponentTwoDroppedOut",
			"Team1.activeRosterUserIds as opponentOneActiveRoster",
			"Team2.activeRosterUserIds as opponentTwoActiveRoster",
			// participants are fetched flat below: nesting made SQLite build and re-parse a JSON document per game
			jsonArrayFrom(
				eb
					.selectFrom("TournamentMatchGameResult")
					.select([
						"TournamentMatchGameResult.id",
						"TournamentMatchGameResult.stageId",
						"TournamentMatchGameResult.mode",
						"TournamentMatchGameResult.winnerTeamId",
					])
					.whereRef(
						"TournamentMatchGameResult.matchId",
						"=",
						"TournamentMatch.id",
					)
					.orderBy("TournamentMatchGameResult.number", "asc"),
			).as("maps"),
		])
		.where("TournamentStage.tournamentId", "=", tournamentId)
		.where("TournamentMatch.winnerSide", "is not", null)
		// not strictly accurate, ordering by the tournament structure would be an improvement
		.orderBy("TournamentMatch.id", "asc")
		.execute();

	const memberUserIdsByTeamId =
		await findMemberUserIdsByTournamentId(tournamentId);
	const participantsByGameResultId =
		await findFinishedMatchParticipantsByTournamentId(tournamentId);

	return rows.map((row) => {
		const opponentOne: AllMatchResultOpponent = {
			id: row.opponentOneId,
			score: row.opponentOneScore,
			droppedOut: row.opponentOneDroppedOut === 1,
			activeRosterUserIds: row.opponentOneActiveRoster,
			memberUserIds: memberUserIdsByTeamId.get(row.opponentOneId) ?? [],
		};
		const opponentTwo: AllMatchResultOpponent = {
			id: row.opponentTwoId,
			score: row.opponentTwoScore,
			droppedOut: row.opponentTwoDroppedOut === 1,
			activeRosterUserIds: row.opponentTwoActiveRoster,
			memberUserIds: memberUserIdsByTeamId.get(row.opponentTwoId) ?? [],
		};

		invariant(row.winnerSide, "Match has no winner");

		return {
			opponentOne,
			opponentTwo,
			winnerSide: row.winnerSide,
			roundMaps: row.roundMaps,
			maps: row.maps.map(({ id, ...map }) => {
				const participants = participantsByGameResultId.get(id) ?? [];

				invariant(participants.length > 0, "No participants found");
				invariant(
					participants.every(
						(participant) => typeof participant.tournamentTeamId === "number",
					),
					"Some participants have no team id",
				);
				invariant(
					participants.every(
						(participant) =>
							participant.tournamentTeamId === row.opponentOneId ||
							participant.tournamentTeamId === row.opponentTwoId,
					),
					"Some participants have an invalid team id",
				);

				return { ...map, participants };
			}),
		};
	});
}

/** Member user ids of every team of the tournament, keyed by team id. */
async function findMemberUserIdsByTournamentId(tournamentId: number) {
	const rows = await db
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.select([
			"TournamentTeamMember.tournamentTeamId",
			"TournamentTeamMember.userId",
		])
		.where("TournamentTeam.tournamentId", "=", tournamentId)
		.execute();

	const result = new Map<number, number[]>();
	for (const { tournamentTeamId, userId } of rows) {
		const userIds = result.get(tournamentTeamId);
		if (userIds) {
			userIds.push(userId);
		} else {
			result.set(tournamentTeamId, [userId]);
		}
	}

	return result;
}

/** Participants of every game of the tournament's finished matches, keyed by game result id. */
async function findFinishedMatchParticipantsByTournamentId(
	tournamentId: number,
) {
	const rows = await db
		.selectFrom("TournamentMatchGameResultParticipant")
		.innerJoin(
			"TournamentMatchGameResult",
			"TournamentMatchGameResult.id",
			"TournamentMatchGameResultParticipant.matchGameResultId",
		)
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchGameResult.matchId",
		)
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select([
			"TournamentMatchGameResultParticipant.matchGameResultId",
			"TournamentMatchGameResultParticipant.tournamentTeamId",
			"TournamentMatchGameResultParticipant.userId",
		])
		.where("TournamentStage.tournamentId", "=", tournamentId)
		.where("TournamentMatch.winnerSide", "is not", null)
		.execute();

	const result = new Map<
		number,
		AllMatchResult["maps"][number]["participants"]
	>();
	for (const row of rows) {
		const participant = {
			tournamentTeamId: row.tournamentTeamId,
			userId: row.userId,
		};
		const participants = result.get(row.matchGameResultId);
		if (participants) {
			participants.push(participant);
		} else {
			result.set(row.matchGameResultId, [participant]);
		}
	}

	return result;
}

/** Every user who played at least one map of the tournament with the ids of the matches they played in, ordered by user id. */
export async function findUserParticipationByTournamentId(
	tournamentId: number,
) {
	// deduplicating users per match keeps each temp B-tree small, one over every participant row of a big tournament is twice as slow
	const matches = await db
		.selectFrom("TournamentMatch as Match")
		.innerJoin("TournamentStage as Stage", "Stage.id", "Match.stageId")
		.select((eb) => [
			"Match.id as matchId",
			eb
				.selectFrom("TournamentMatchGameResult as GameResult")
				.innerJoin(
					"TournamentMatchGameResultParticipant as Participant",
					"Participant.matchGameResultId",
					"GameResult.id",
				)
				.select(({ fn }) =>
					fn
						.agg<number[]>("json_group_array", ["Participant.userId"])
						.distinct()
						.as("userIds"),
				)
				.whereRef("GameResult.matchId", "=", "Match.id")
				.as("userIds"),
		])
		.where("Stage.tournamentId", "=", tournamentId)
		.$narrowType<{ userIds: NotNull }>()
		.execute();

	const matchIdsByUserId = new Map<number, number[]>();
	for (const { matchId, userIds } of matches) {
		for (const userId of userIds) {
			const matchIds = matchIdsByUserId.get(userId);
			if (matchIds) {
				matchIds.push(matchId);
			} else {
				matchIdsByUserId.set(userId, [matchId]);
			}
		}
	}

	return Array.from(matchIdsByUserId, ([userId, matchIds]) => ({
		userId,
		matchIds,
	})).sort((a, b) => a.userId - b.userId);
}

export type FindByTournamentTeamIdItem = Unwrapped<
	typeof findByTournamentTeamId
>;
export function findByTournamentTeamId(tournamentTeamId: number) {
	return db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentRound",
			"TournamentRound.id",
			"TournamentMatch.roundId",
		)
		.innerJoin(
			"TournamentGroup",
			"TournamentGroup.id",
			"TournamentMatch.groupId",
		)
		.innerJoin("TournamentTeam as otherTeam", (join) =>
			join.on((eb) =>
				eb.or([
					eb.and([
						eb(opponentOneId, "!=", tournamentTeamId),
						eb(opponentOneId, "=", eb.ref("otherTeam.id")),
					]),
					eb.and([
						eb(opponentTwoId, "!=", tournamentTeamId),
						eb(opponentTwoId, "=", eb.ref("otherTeam.id")),
					]),
				]),
			),
		)
		.select(({ eb }) => [
			"TournamentMatch.id as tournamentMatchId",
			"TournamentMatch.winnerSide",
			sql<Side>`iif(${opponentOneId} = ${tournamentTeamId}, 'opponent1', 'opponent2')`.as(
				"teamSide",
			),
			opponentOneScore.as("opponentOneScore"),
			opponentTwoScore.as("opponentTwoScore"),
			"otherTeam.name as otherTeamName",
			"otherTeam.id as otherTeamId",
			"TournamentRound.number as roundNumber",
			"TournamentRound.stageId",
			"TournamentRound.section",
			jsonArrayFrom(
				eb
					.selectFrom("TournamentMatchGameResult")
					.select([
						"TournamentMatchGameResult.mode",
						"TournamentMatchGameResult.stageId",
						"TournamentMatchGameResult.source",
						sql<number>`"TournamentMatchGameResult"."winnerTeamId" = ${tournamentTeamId}`.as(
							"wasWinner",
						),
					])
					.whereRef(
						"TournamentMatchGameResult.matchId",
						"=",
						"TournamentMatch.id",
					)
					.orderBy("TournamentMatchGameResult.number", "asc"),
			).as("matches"),
			jsonArrayFrom(
				eb
					.selectFrom("User")
					.innerJoin(
						"TournamentMatchGameResultParticipant",
						"TournamentMatchGameResultParticipant.userId",
						"User.id",
					)
					.innerJoin(
						"TournamentMatchGameResult",
						"TournamentMatchGameResult.id",
						"TournamentMatchGameResultParticipant.matchGameResultId",
					)
					.innerJoin("TournamentTeamMember", (join) =>
						join
							.onRef("TournamentTeamMember.userId", "=", "User.id")
							.onRef(
								"TournamentTeamMember.tournamentTeamId",
								"=",
								"otherTeam.id",
							),
					)
					.select((playerEb) => [...commonUserSelect(playerEb), "User.country"])
					.whereRef(
						"TournamentMatchGameResult.matchId",
						"=",
						"TournamentMatch.id",
					)
					.distinct(),
			).as("players"),
		])
		.where((eb) =>
			eb.or([
				eb(opponentOneId, "=", tournamentTeamId),
				eb(opponentTwoId, "=", tournamentTeamId),
			]),
		)
		.where("TournamentMatch.winnerSide", "is not", null)
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("TournamentMatchGameResult")
					.select("TournamentMatchGameResult.id")
					.whereRef(
						"TournamentMatchGameResult.matchId",
						"=",
						"TournamentMatch.id",
					),
			),
		)
		.orderBy("TournamentRound.stageId", "asc")
		.orderBy("TournamentGroup.number", "asc")
		.orderBy(
			sql`case "TournamentRound"."section" when 'winners' then 1 when 'losers' then 2 when 'finals' then 3 else 0 end`,
			"asc",
		)
		.orderBy("TournamentRound.number", "asc")
		.execute();
}

/** Open candidate times of the set's scheduling board, earliest first, with who put them up. */
export function findScheduleProposalsByMatchId(matchId: number) {
	return db
		.selectFrom("TournamentMatchScheduleProposal")
		.innerJoin("User", "User.id", "TournamentMatchScheduleProposal.authorId")
		.select((eb) => [
			"TournamentMatchScheduleProposal.id",
			"TournamentMatchScheduleProposal.tournamentTeamId",
			"TournamentMatchScheduleProposal.proposedAt",
			"TournamentMatchScheduleProposal.createdAt",
			commonUserJsonObject(eb).as("author"),
		])
		.where("TournamentMatchScheduleProposal.matchId", "=", matchId)
		.orderBy("TournamentMatchScheduleProposal.proposedAt", "asc")
		.execute();
}

/** The match's open TO request. */
export function findOpenToRequestByMatchId(matchId: number) {
	return db
		.selectFrom("TournamentMatchToRequest")
		.select([
			"TournamentMatchToRequest.id",
			"TournamentMatchToRequest.tournamentTeamId",
			"TournamentMatchToRequest.requestedByUserId",
			"TournamentMatchToRequest.createdAt",
		])
		.where("TournamentMatchToRequest.matchId", "=", matchId)
		.where("TournamentMatchToRequest.clearedAt", "is", null)
		.executeTakeFirst();
}

/** Open TO requests of the tournament's matches, oldest first, with who asked. */
export function findAllOpenToRequestsByTournamentId(tournamentId: number) {
	return db
		.selectFrom("TournamentMatchToRequest")
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchToRequest.matchId",
		)
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.innerJoin("User", "User.id", "TournamentMatchToRequest.requestedByUserId")
		.select((eb) => [
			"TournamentMatchToRequest.id",
			"TournamentMatchToRequest.matchId",
			"TournamentMatchToRequest.tournamentTeamId",
			"TournamentMatchToRequest.createdAt",
			commonUserJsonObject(eb).as("requestedBy"),
		])
		.where("TournamentMatchToRequest.clearedAt", "is", null)
		.where("TournamentStage.tournamentId", "=", tournamentId)
		.orderBy("TournamentMatchToRequest.createdAt", "asc")
		.orderBy("TournamentMatchToRequest.id", "asc")
		.execute();
}

/** Per match of the tournament, when its last game was reported. */
export function findLastResultAtsByTournamentId(tournamentId: number) {
	return db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select((eb) => [
			"TournamentMatch.id",
			eb
				.selectFrom("TournamentMatchGameResult")
				.select(({ fn }) =>
					fn.max("TournamentMatchGameResult.createdAt").as("lastResultAt"),
				)
				.whereRef(
					"TournamentMatchGameResult.matchId",
					"=",
					"TournamentMatch.id",
				)
				.as("lastResultAt"),
		])
		.where("TournamentStage.tournamentId", "=", tournamentId)
		.execute();
}

/** Undecided league sets of the users' teams agreed to be played inside the window, one row per member; the blocks their schedules show. */
export function findScheduledByUserIds({
	userIds,
	startsAt,
	endsAt,
}: {
	userIds: Array<number>;
	startsAt: number;
	endsAt: number;
}) {
	if (userIds.length === 0) return Promise.resolve([]);

	return scheduledMatchesQuery()
		.innerJoin(
			"TournamentTeamMember",
			"TournamentTeamMember.tournamentTeamId",
			"TournamentTeam.id",
		)
		.select(["TournamentTeamMember.userId", "CalendarEvent.name"])
		.where("TournamentTeamMember.userId", "in", userIds)
		.where("TournamentMatch.scheduledAt", ">=", startsAt)
		.where("TournamentMatch.scheduledAt", "<", endsAt)
		.execute();
}

interface ScheduledByUserIdArgs {
	userId: number;
	startsAt: number;
	endsAt: number;
}

const scheduledByUserIdQuery = precompileSelect(
	({ userId, startsAt, endsAt }: ScheduledByUserIdArgs) =>
		scheduledMatchesQuery()
			.innerJoin(
				"TournamentTeamMember",
				"TournamentTeamMember.tournamentTeamId",
				"TournamentTeam.id",
			)
			.innerJoin("TournamentTeam as Opponent", (join) =>
				join.on((eb) =>
					eb.or([
						eb.and([
							eb(opponentOneId, "!=", eb.ref("TournamentTeam.id")),
							eb(opponentOneId, "=", eb.ref("Opponent.id")),
						]),
						eb.and([
							eb(opponentTwoId, "!=", eb.ref("TournamentTeam.id")),
							eb(opponentTwoId, "=", eb.ref("Opponent.id")),
						]),
					]),
				),
			)
			.select((eb) => [
				"CalendarEvent.name as tournamentName",
				tournamentLogoWithDefault(eb).as("logoUrl"),
				"TournamentTeam.name as ownTeamName",
				"Opponent.name as opponentTeamName",
			])
			.where("TournamentTeamMember.userId", "=", userId)
			.where("TournamentMatch.scheduledAt", ">=", startsAt)
			.where("TournamentMatch.scheduledAt", "<", endsAt)
			.orderBy("TournamentMatch.scheduledAt", "asc"),
);

/** Undecided league sets of the user's teams agreed to be played inside the window, for the sidebar's events. */
export function findScheduledByUserId(args: ScheduledByUserIdArgs) {
	return scheduledByUserIdQuery.execute(args);
}

/** Undecided league sets agreed to be played inside the window (startsAt, endsAt], with both rosters. */
export function findScheduledBetween({
	startsAt,
	endsAt,
}: {
	startsAt: number;
	endsAt: number;
}) {
	return db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.innerJoin("TournamentTeam as TeamOne", (join) =>
			join.on(opponentOneId, "=", sql.ref("TeamOne.id")),
		)
		.innerJoin("TournamentTeam as TeamTwo", (join) =>
			join.on(opponentTwoId, "=", sql.ref("TeamTwo.id")),
		)
		.select((eb) => [
			"TournamentMatch.id",
			"TournamentMatch.scheduledAt",
			"TournamentStage.tournamentId",
			"TeamOne.id as teamOneId",
			"TeamOne.name as teamOneName",
			"TeamTwo.id as teamTwoId",
			"TeamTwo.name as teamTwoName",
			jsonArrayFrom(
				eb
					.selectFrom("TournamentTeamMember")
					.select([
						"TournamentTeamMember.userId",
						"TournamentTeamMember.tournamentTeamId",
					])
					.where((innerEb) =>
						innerEb.or([
							innerEb(
								"TournamentTeamMember.tournamentTeamId",
								"=",
								innerEb.ref("TeamOne.id"),
							),
							innerEb(
								"TournamentTeamMember.tournamentTeamId",
								"=",
								innerEb.ref("TeamTwo.id"),
							),
						]),
					),
			).as("members"),
		])
		.where("TournamentMatch.winnerSide", "is", null)
		.where("TournamentMatch.scheduledAt", ">", startsAt)
		.where("TournamentMatch.scheduledAt", "<=", endsAt)
		.$narrowType<{ scheduledAt: NotNull }>()
		.execute();
}

/**
 * Puts the candidate times on the set's board; ones the team already has there are skipped.
 * @internal
 */
export function insertScheduleProposals({
	matchId,
	tournamentTeamId,
	authorId,
	proposedAts,
}: {
	matchId: number;
	tournamentTeamId: number;
	authorId: number;
	proposedAts: Array<number>;
}) {
	return db
		.insertInto("TournamentMatchScheduleProposal")
		.values(
			proposedAts.map((proposedAt) => ({
				matchId,
				tournamentTeamId,
				authorId,
				proposedAt,
			})),
		)
		.onConflict((oc) => oc.doNothing())
		.returning("id")
		.execute();
}

/** Makes `proposedAts` the team's candidates on the set's board: missing ones are added, ones not listed are taken off. Returns the added rows. */
export function replaceScheduleProposals({
	matchId,
	tournamentTeamId,
	authorId,
	proposedAts,
}: {
	matchId: number;
	tournamentTeamId: number;
	authorId: number;
	proposedAts: Array<number>;
}) {
	return db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("TournamentMatchScheduleProposal")
			.where("TournamentMatchScheduleProposal.matchId", "=", matchId)
			.where(
				"TournamentMatchScheduleProposal.tournamentTeamId",
				"=",
				tournamentTeamId,
			)
			.$if(proposedAts.length > 0, (qb) =>
				qb.where(
					"TournamentMatchScheduleProposal.proposedAt",
					"not in",
					proposedAts,
				),
			)
			.execute();

		if (proposedAts.length === 0) return [];

		return trx
			.insertInto("TournamentMatchScheduleProposal")
			.values(
				proposedAts.map((proposedAt) => ({
					matchId,
					tournamentTeamId,
					authorId,
					proposedAt,
				})),
			)
			.onConflict((oc) => oc.doNothing())
			.returning("id")
			.execute();
	});
}

export function findScheduleProposalById(id: number) {
	return db
		.selectFrom("TournamentMatchScheduleProposal")
		.selectAll()
		.where("TournamentMatchScheduleProposal.id", "=", id)
		.executeTakeFirst();
}

/** Takes one team's candidates off the board, e.g. when the other team declines a reschedule. Returns the count deleted. */
export async function deleteScheduleProposalsByTeam({
	matchId,
	tournamentTeamId,
}: {
	matchId: number;
	tournamentTeamId: number;
}) {
	const result = await db
		.deleteFrom("TournamentMatchScheduleProposal")
		.where("TournamentMatchScheduleProposal.matchId", "=", matchId)
		.where(
			"TournamentMatchScheduleProposal.tournamentTeamId",
			"=",
			tournamentTeamId,
		)
		.executeTakeFirst();

	return Number(result.numDeletedRows);
}

/** Agrees the set's time, clearing the board; `setByOrganizer` closes the board for the teams. */
export function scheduleMatch({
	matchId,
	scheduledAt,
	setByOrganizer,
}: {
	matchId: number;
	scheduledAt: number;
	setByOrganizer: boolean;
}) {
	return db.transaction().execute(async (trx) => {
		await trx
			.updateTable("TournamentMatch")
			.set({
				scheduledAt,
				scheduleSetByOrganizer: toDBBoolean(setByOrganizer),
			})
			.where("TournamentMatch.id", "=", matchId)
			.execute();

		await trx
			.deleteFrom("TournamentMatchScheduleProposal")
			.where("TournamentMatchScheduleProposal.matchId", "=", matchId)
			.execute();
	});
}

/**
 * Opens a TO request on the match for `tournamentTeamId`, `requestedByUserId` = the actor.
 * Throws a unique constraint error when the match already has one open.
 */
export async function insertToRequest({
	matchId,
	tournamentTeamId,
}: {
	matchId: number;
	tournamentTeamId: number;
}) {
	const row = await db
		.insertInto("TournamentMatchToRequest")
		.values({ matchId, tournamentTeamId, requestedByUserId: actorId() })
		.returning("id")
		.executeTakeFirstOrThrow();

	return row.id;
}

/** Clears the match's open TO request, `clearedByUserId` = the actor. Returns whether one was open. */
export async function clearOpenToRequestByMatchId(matchId: number) {
	const result = await db
		.updateTable("TournamentMatchToRequest")
		.set({ clearedAt: databaseTimestampNow(), clearedByUserId: actorId() })
		.where("TournamentMatchToRequest.matchId", "=", matchId)
		.where("TournamentMatchToRequest.clearedAt", "is", null)
		.executeTakeFirst();

	return Number(result.numUpdatedRows) > 0;
}

/** Clears the open TO requests of the matches without anyone clearing them, as when a match goes back to waiting for a team. */
export async function clearOpenToRequestsByMatchIds(
	matchIds: number[],
	trx: Transaction<DB>,
) {
	if (matchIds.length === 0) return;

	await trx
		.updateTable("TournamentMatchToRequest")
		.set({ clearedAt: databaseTimestampNow() })
		.where("TournamentMatchToRequest.matchId", "in", matchIds)
		.where("TournamentMatchToRequest.clearedAt", "is", null)
		.execute();
}

/** Undecided matches with an agreed time and one of their teams joined as `TournamentTeam`. */
function scheduledMatchesQuery() {
	return db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentStage.tournamentId",
		)
		.innerJoin("TournamentTeam", (join) =>
			join.on((eb) =>
				eb.or([
					eb(opponentOneId, "=", eb.ref("TournamentTeam.id")),
					eb(opponentTwoId, "=", eb.ref("TournamentTeam.id")),
				]),
			),
		)
		.select([
			"TournamentMatch.id",
			"TournamentMatch.scheduledAt",
			"TournamentStage.tournamentId",
			"TournamentTeam.id as tournamentTeamId",
		])
		.where("TournamentMatch.winnerSide", "is", null)
		.$narrowType<{ scheduledAt: NotNull }>();
}
