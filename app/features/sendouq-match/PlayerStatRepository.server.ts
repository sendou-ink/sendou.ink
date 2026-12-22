import {
	type ExpressionBuilder,
	type NotNull,
	type SqlBool,
	sql,
	type Transaction,
} from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { DB, Tables } from "~/db/tables";
import { countsForSeasonStats } from "~/features/tournament-bracket/core/summarizer.server";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import {
	commonUserSelect,
	jsonArrayFrom,
	latestSkillPerSeason,
	tournamentLogoWithDefault,
} from "~/utils/kysely.server";
import * as PlayerResults from "./core/PlayerResults";

const BEST_SET_OPPONENTS_WITH_SKILL_NEEDED = 2;
/** How many extra SendouQ sets to consider so that the roster deduplication still has enough left to return. */
const BEST_SET_CANDIDATES_PER_RESULT = 10;
const TOURNAMENT_FIELD_STRENGTH_PLACEMENT = 8;

const opponentOneId = sql<number>`"TournamentMatch"."opponentOne" ->> '$.id'`;
const opponentTwoId = sql<number>`"TournamentMatch"."opponentTwo" ->> '$.id'`;

export function upsertMapResults(
	results: Pick<
		Tables["MapResult"],
		"losses" | "wins" | "userId" | "mode" | "stageId" | "season"
	>[],
	trx?: Transaction<DB>,
) {
	const executor = trx ?? db;

	return executor
		.insertInto("MapResult")
		.values(results)
		.onConflict((oc) =>
			oc.columns(["userId", "stageId", "mode", "season"]).doUpdateSet((eb) => ({
				wins: eb("MapResult.wins", "+", eb.ref("excluded.wins")),
				losses: eb("MapResult.losses", "+", eb.ref("excluded.losses")),
			})),
		)
		.execute();
}

/** Aggregated map win/loss record for a user in a given season. */
export async function findSeasonMapWinrateByUserId({
	userId,
	season,
}: {
	userId: number;
	season: number;
}): Promise<{ wins: number; losses: number }> {
	const row = await db
		.selectFrom("MapResult")
		.select(({ fn }) => [
			fn.sum<number>("wins").as("wins"),
			fn.sum<number>("losses").as("losses"),
		])
		.where("userId", "=", userId)
		.where("season", "=", season)
		.groupBy("userId")
		.executeTakeFirst();

	return row ?? { wins: 0, losses: 0 };
}

/** Per-stage per-mode win/loss breakdown for a user in a given season. */
export async function findSeasonStagesByUserId({
	userId,
	season,
}: {
	userId: number;
	season: number;
}) {
	const rows = await db
		.selectFrom("MapResult")
		.select(["wins", "losses", "stageId", "mode"])
		.where("userId", "=", userId)
		.where("season", "=", season)
		.execute();

	return rows.reduce<
		Partial<
			Record<
				StageId,
				Partial<Record<ModeShort, { wins: number; losses: number }>>
			>
		>
	>((acc, cur) => {
		if (!acc[cur.stageId]) acc[cur.stageId] = {};

		acc[cur.stageId]![cur.mode] = {
			wins: cur.wins,
			losses: cur.losses,
		};

		return acc;
	}, {});
}

/** Per-mode per-stage win/loss records of a user, summed over the given seasons. */
export function findMapResultsByUserIdAndSeasons({
	userId,
	seasons,
}: {
	userId: number;
	seasons: number[];
}) {
	return db
		.selectFrom("MapResult")
		.select(({ fn }) => [
			"mode",
			"stageId",
			fn.sum<number>("wins").as("wins"),
			fn.sum<number>("losses").as("losses"),
		])
		.where("userId", "=", userId)
		.where("season", "in", seasons)
		.groupBy(["mode", "stageId"])
		.execute();
}

/**
 * The user's set record and their results with every mate and against every enemy, most played first.
 * SendouQ and ranked tournaments, of every season if none is given.
 */
export async function findPlayerResultsByUserId(args: {
	userId: number;
	season?: number;
}) {
	return PlayerResults.summarize(args.userId, [
		...(await findSendouQPlayedSets(args)),
		...(await findTournamentPlayedSets(args)),
	]);
}

/** The given player results with the user each is about, in the same order. */
export async function findAllPlayerResultUsers<
	T extends { otherUserId: number },
>(results: T[]) {
	if (results.length === 0) return [];

	const users = await db
		.selectFrom("User")
		.select((eb) => commonUserSelect(eb))
		.where(
			"User.id",
			"in",
			results.map((result) => result.otherUserId),
		)
		.execute();
	const userById = new Map(users.map((user) => [user.id, user]));

	return results.flatMap((result) => {
		const user = userById.get(result.otherUserId);
		return user ? [{ ...result, user }] : [];
	});
}

/** Oldest-first scores of every set the user played in a season, SendouQ and ranked tournaments. */
export async function findSeasonSetScoresByUserId(args: {
	userId: number;
	season: number;
}): Promise<Array<{ ownScore: number; opponentScore: number }>> {
	const sqSets = await sqSetScoresQuery(args)
		.select("GroupMatch.createdAt as playedAt")
		.groupBy("GroupMatch.id")
		.execute();
	const tournamentSets = await db
		.selectFrom(tournamentSetsQuery(args).as("TournamentSet"))
		.select((eb) => [
			"TournamentSet.playedAt",
			tournamentSetGamesWonCount(eb, "own").as("ownScore"),
			tournamentSetGamesWonCount(eb, "opponent").as("opponentScore"),
		])
		.execute();

	return [...sqSets, ...tournamentSets]
		.sort((a, b) => a.playedAt - b.playedAt)
		.map((set) => ({
			ownScore: set.ownScore,
			opponentScore: set.opponentScore,
		}));
}

/** One row per other player of each set the user played in a season, SendouQ and ranked tournaments. */
export async function findSeasonSetParticipantsByUserId(args: {
	userId: number;
	season: number;
}): Promise<
	Array<{ otherUserId: number; type: "MATE" | "ENEMY"; playedAt: number }>
> {
	const sqParticipants = await sqSeasonMatchesQuery(args)
		.innerJoin("GroupMember as OtherMember", (join) =>
			join
				.onRef("OtherMember.userId", "!=", "OwnMember.userId")
				.on((eb) =>
					eb("OtherMember.groupId", "in", [
						eb.ref("GroupMatch.alphaGroupId"),
						eb.ref("GroupMatch.bravoGroupId"),
					]),
				),
		)
		.select([
			"OtherMember.userId as otherUserId",
			sql<
				"MATE" | "ENEMY"
			>`iif("OtherMember"."groupId" = "OwnMember"."groupId", 'MATE', 'ENEMY')`.as(
				"type",
			),
			"GroupMatch.createdAt as playedAt",
		])
		.execute();
	const tournamentParticipants = await db
		.selectFrom(tournamentSetsQuery(args).as("TournamentSet"))
		.innerJoin(
			"TournamentMatchGameResult as SetGame",
			"SetGame.matchId",
			"TournamentSet.tournamentMatchId",
		)
		.innerJoin(
			"TournamentMatchGameResultParticipant as OtherParticipant",
			"OtherParticipant.matchGameResultId",
			"SetGame.id",
		)
		.select([
			"OtherParticipant.userId as otherUserId",
			sql<
				"MATE" | "ENEMY"
			>`iif("OtherParticipant"."tournamentTeamId" = "TournamentSet"."ownTeamId", 'MATE', 'ENEMY')`.as(
				"type",
			),
			"TournamentSet.playedAt",
		])
		.where("OtherParticipant.userId", "!=", args.userId)
		.groupBy(["TournamentSet.tournamentMatchId", "OtherParticipant.userId"])
		.execute();

	return [...sqParticipants, ...tournamentParticipants];
}

/**
 * The user's won sets of a season, best first by average opponent ordinal at play time. SendouQ
 * and ranked tournaments; tournament sets need at least two opponents with a calculated skill.
 * Only the best set against each opponent roster is included.
 */
export async function findSeasonBestSetsByUserId({
	userId,
	season,
	limit,
}: {
	userId: number;
	season: number;
	limit: number;
}) {
	const sqSets = await db
		.selectFrom(
			sqSetScoresQuery({ userId, season })
				.select([
					"GroupMatch.id as groupMatchId",
					// raw iif: the opposing group is whichever side of the match the user's group is not
					sql<number>`iif("OwnMember"."groupId" = "GroupMatch"."alphaGroupId", "GroupMatch"."bravoGroupId", "GroupMatch"."alphaGroupId")`.as(
						"opponentGroupId",
					),
				])
				.groupBy("GroupMatch.id")
				.as("SqSet"),
		)
		.select((eb) => [
			"SqSet.ownScore",
			"SqSet.opponentScore",
			eb
				.selectFrom("Skill as OpponentSkill")
				.select(({ fn }) =>
					fn.avg<number>("OpponentSkill.ordinal").as("average"),
				)
				.whereRef("OpponentSkill.groupMatchId", "=", "SqSet.groupMatchId")
				.where((ieb) =>
					ieb(
						"OpponentSkill.userId",
						"in",
						ieb
							.selectFrom("GroupMember")
							.select("GroupMember.userId")
							.whereRef("GroupMember.groupId", "=", "SqSet.opponentGroupId"),
					),
				)
				.as("avgOpponentOrdinal"),
			jsonArrayFrom(
				eb
					.selectFrom("GroupMember")
					.innerJoin("User", "User.id", "GroupMember.userId")
					.select(["User.id", "User.username", "User.country"])
					.whereRef("GroupMember.groupId", "=", "SqSet.opponentGroupId")
					.orderBy("User.username", "asc"),
			).as("opponentPlayers"),
		])
		.whereRef("SqSet.ownScore", ">", "SqSet.opponentScore")
		.orderBy("avgOpponentOrdinal", "desc")
		.limit(limit * BEST_SET_CANDIDATES_PER_RESULT)
		.execute();
	const tournamentSets = await db
		.selectFrom(tournamentSetsQuery({ userId, season }).as("TournamentSet"))
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentSet.tournamentId",
		)
		.select((eb) => {
			const opponentUserIds = eb
				.selectFrom(
					"TournamentMatchGameResultParticipant as OpponentParticipant",
				)
				.innerJoin(
					"TournamentMatchGameResult as OpponentGameResult",
					"OpponentGameResult.id",
					"OpponentParticipant.matchGameResultId",
				)
				.select("OpponentParticipant.userId")
				.distinct()
				.whereRef(
					"OpponentGameResult.matchId",
					"=",
					"TournamentSet.tournamentMatchId",
				)
				.whereRef(
					"OpponentParticipant.tournamentTeamId",
					"!=",
					"TournamentSet.ownTeamId",
				);

			return [
				tournamentSetGamesWonCount(eb, "own").as("ownScore"),
				tournamentSetGamesWonCount(eb, "opponent").as("opponentScore"),
				"CalendarEvent.name as tournamentName",
				eb
					.selectFrom("Skill as OpponentSkill")
					.select(({ fn }) =>
						fn.avg<number>("OpponentSkill.ordinal").as("average"),
					)
					.whereRef(
						"OpponentSkill.tournamentId",
						"=",
						"TournamentSet.tournamentId",
					)
					.where("OpponentSkill.userId", "in", opponentUserIds)
					.as("avgOpponentOrdinal"),
				eb
					.selectFrom("Skill as OpponentSkill")
					.select(({ fn }) => fn.countAll<number>().as("count"))
					.whereRef(
						"OpponentSkill.tournamentId",
						"=",
						"TournamentSet.tournamentId",
					)
					.where("OpponentSkill.userId", "in", opponentUserIds)
					.$asScalar()
					.$notNull()
					.as("opponentsWithSkillCount"),
				jsonArrayFrom(
					eb
						.selectFrom("User")
						.select(["User.id", "User.username", "User.country"])
						.where("User.id", "in", opponentUserIds)
						.orderBy("User.username", "asc"),
				).as("opponentPlayers"),
			];
		})
		.execute();

	const sets = [
		...sqSets.flatMap((set) =>
			set.avgOpponentOrdinal === null
				? []
				: [
						{
							ownScore: set.ownScore,
							opponentScore: set.opponentScore,
							avgOpponentOrdinal: set.avgOpponentOrdinal,
							opponentPlayers: set.opponentPlayers,
							tournamentName: null,
						},
					],
		),
		...tournamentSets.flatMap((set) =>
			set.avgOpponentOrdinal === null ||
			set.ownScore <= set.opponentScore ||
			set.opponentsWithSkillCount < BEST_SET_OPPONENTS_WITH_SKILL_NEEDED
				? []
				: [
						{
							ownScore: set.ownScore,
							opponentScore: set.opponentScore,
							avgOpponentOrdinal: set.avgOpponentOrdinal,
							opponentPlayers: set.opponentPlayers,
							tournamentName: set.tournamentName,
						},
					],
		),
	].sort((a, b) => b.avgOpponentOrdinal - a.avgOpponentOrdinal);

	// keeps the best set played against each distinct set of opponents
	return R.uniqueBy(sets, (set) =>
		set.opponentPlayers
			.map((player) => player.id)
			.toSorted((a, b) => a - b)
			.join("-"),
	).slice(0, limit);
}

/** Placement and field size of each of the user's ranked tournament results in a season. */
export async function findSeasonTournamentPlacementsByUserId({
	userId,
	season,
}: {
	userId: number;
	season: number;
}) {
	return db
		.selectFrom("Skill")
		.innerJoin("TournamentResult", (join) =>
			join
				.onRef("TournamentResult.tournamentId", "=", "Skill.tournamentId")
				.on("TournamentResult.userId", "=", userId),
		)
		.select(["TournamentResult.placement", "TournamentResult.participantCount"])
		.where("Skill.userId", "=", userId)
		.where("Skill.season", "=", season)
		.execute();
}

/** The user's ranked tournament results of a season with tier, field size and the average end-of-season ordinal of the top 8, for picking their best run. */
export async function findSeasonTournamentRunsByUserId({
	userId,
	season,
}: {
	userId: number;
	season: number;
}) {
	return db
		.selectFrom("Skill")
		.innerJoin("TournamentResult", (join) =>
			join
				.onRef("TournamentResult.tournamentId", "=", "Skill.tournamentId")
				.on("TournamentResult.userId", "=", userId),
		)
		.innerJoin("Tournament", "Tournament.id", "Skill.tournamentId")
		.innerJoin("CalendarEvent", "CalendarEvent.tournamentId", "Tournament.id")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentResult.tournamentTeamId",
		)
		.leftJoin("TournamentDivisionTier", (join) =>
			join
				.onRef(
					"TournamentDivisionTier.tournamentId",
					"=",
					"TournamentResult.tournamentId",
				)
				.on(
					sql<SqlBool>`"TournamentDivisionTier"."bracketIdx" = coalesce("TournamentTeam"."startingBracketIdx", 0)`,
				),
		)
		.select((eb) => [
			"TournamentResult.placement",
			"TournamentResult.participantCount as teamsCount",
			sql<
				Tables["Tournament"]["tier"]
			>`coalesce("TournamentDivisionTier"."tier", "Tournament"."tier")`.as(
				"tier",
			),
			"CalendarEvent.name",
			tournamentLogoWithDefault(eb).as("logoUrl"),
			eb
				.selectFrom(
					latestSkillPerSeason({ season, by: "userId" })
						.where(
							"Skill.userId",
							"in",
							eb
								.selectFrom("TournamentResult as TopEightResult")
								.innerJoin(
									"TournamentTeam as TopEightTeam",
									"TopEightTeam.id",
									"TopEightResult.tournamentTeamId",
								)
								.select("TopEightResult.userId")
								.whereRef("TopEightResult.tournamentId", "=", "Tournament.id")
								.where(
									"TopEightResult.placement",
									"<=",
									TOURNAMENT_FIELD_STRENGTH_PLACEMENT,
								)
								.where(
									sql<SqlBool>`coalesce("TopEightTeam"."startingBracketIdx", 0) = coalesce("TournamentTeam"."startingBracketIdx", 0)`,
								),
						)
						.as("TopEightLatestSkill"),
				)
				.select(({ fn }) =>
					fn.avg<number>("TopEightLatestSkill.ordinal").as("average"),
				)
				.as("topEightAvgOrdinal"),
		])
		.where("Skill.userId", "=", userId)
		.where("Skill.season", "=", season)
		.execute();
}

async function findSendouQPlayedSets(args: {
	userId: number;
	season?: number;
}): Promise<PlayerResults.PlayedSet[]> {
	const matches = await sqSeasonMatchesQuery(args)
		.select((eb) => [
			"GroupMatch.alphaGroupId",
			"GroupMatch.bravoGroupId",
			jsonArrayFrom(
				eb
					.selectFrom("GroupMember")
					.select(["GroupMember.userId", "GroupMember.groupId as teamId"])
					.where((ieb) =>
						ieb("GroupMember.groupId", "in", [
							ieb.ref("GroupMatch.alphaGroupId"),
							ieb.ref("GroupMatch.bravoGroupId"),
						]),
					),
			).as("participants"),
			jsonArrayFrom(
				eb
					.selectFrom("GroupMatchMap")
					.select("GroupMatchMap.winnerGroupId")
					.whereRef("GroupMatchMap.matchId", "=", "GroupMatch.id")
					.where("GroupMatchMap.winnerGroupId", "is not", null)
					.orderBy("GroupMatchMap.index", "asc")
					.$narrowType<{ winnerGroupId: NotNull }>(),
			).as("playedMaps"),
		])
		.execute();

	return matches.map((match) => {
		const alphaWins = match.playedMaps.filter(
			(map) => map.winnerGroupId === match.alphaGroupId,
		).length;

		return {
			winnerTeamId:
				alphaWins > match.playedMaps.length / 2
					? match.alphaGroupId
					: match.bravoGroupId,
			games: match.playedMaps.map((map) => ({
				winnerTeamId: map.winnerGroupId,
				participants: match.participants,
			})),
		};
	});
}

/** The season is the one the tournament was finalized to, as a sub who played few maps has no `Skill` row of their own. Any one row tells it: they all share the season. */
async function findTournamentPlayedSets({
	userId,
	season,
}: {
	userId: number;
	season?: number;
}): Promise<PlayerResults.PlayedSet[]> {
	const games = await db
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
		.innerJoin("TournamentTeam as TeamOne", (join) =>
			join.on((eb) => eb(opponentOneId, "=", eb.ref("TeamOne.id"))),
		)
		.innerJoin("TournamentTeam as TeamTwo", (join) =>
			join.on((eb) => eb(opponentTwoId, "=", eb.ref("TeamTwo.id"))),
		)
		.innerJoin(
			"TournamentMatchGameResult",
			"TournamentMatchGameResult.matchId",
			"TournamentMatch.id",
		)
		.select((eb) => [
			"TournamentMatch.id as matchId",
			"TournamentMatch.winnerSide",
			"TournamentMatch.opponentOne",
			"TournamentMatch.opponentTwo",
			"TournamentRound.maps as roundMaps",
			"TeamOne.id as teamOneId",
			"TeamOne.droppedOut as teamOneDroppedOut",
			"TeamTwo.id as teamTwoId",
			"TeamTwo.droppedOut as teamTwoDroppedOut",
			"TournamentMatchGameResult.winnerTeamId",
			jsonArrayFrom(
				eb
					.selectFrom("TournamentMatchGameResultParticipant as Participant")
					.select([
						"Participant.userId",
						"Participant.tournamentTeamId as teamId",
					])
					.whereRef(
						"Participant.matchGameResultId",
						"=",
						"TournamentMatchGameResult.id",
					)
					.where("Participant.tournamentTeamId", "is not", null)
					.$narrowType<{ teamId: NotNull }>(),
			).as("participants"),
		])
		.where("TournamentMatch.winnerSide", "is not", null)
		.where((eb) =>
			eb(
				"TournamentMatch.id",
				"in",
				eb
					.selectFrom("TournamentMatchGameResultParticipant as OwnParticipant")
					.innerJoin(
						"TournamentMatchGameResult as OwnGame",
						"OwnGame.id",
						"OwnParticipant.matchGameResultId",
					)
					.select("OwnGame.matchId")
					.where("OwnParticipant.userId", "=", userId),
			),
		)
		.where((eb) => {
			const tournamentSeason = eb
				.selectFrom("Skill")
				.select("Skill.season")
				.whereRef("Skill.tournamentId", "=", "TournamentStage.tournamentId")
				.limit(1);

			return typeof season === "number"
				? eb(tournamentSeason, "=", season)
				: eb(tournamentSeason, "is not", null);
		})
		.orderBy("TournamentMatch.id", "asc")
		.orderBy("TournamentMatchGameResult.number", "asc")
		.execute();

	return Object.values(R.groupBy(games, (game) => game.matchId)).flatMap(
		(gamesOfMatch) => {
			const [match] = gamesOfMatch;

			const counts = countsForSeasonStats({
				winnerSide: match.winnerSide,
				roundMaps: match.roundMaps,
				opponentOne: {
					score: match.opponentOne?.score,
					droppedOut: Boolean(match.teamOneDroppedOut),
				},
				opponentTwo: {
					score: match.opponentTwo?.score,
					droppedOut: Boolean(match.teamTwoDroppedOut),
				},
			});
			if (!counts) return [];

			return {
				winnerTeamId:
					match.winnerSide === "opponent1" ? match.teamOneId : match.teamTwoId,
				games: gamesOfMatch.map(({ winnerTeamId, participants }) => ({
					winnerTeamId,
					participants,
				})),
			};
		},
	);
}

/** SendouQ sets of the user's season with the map score summed per match; callers add selects and finish with `groupBy("GroupMatch.id")`. */
function sqSetScoresQuery(args: { userId: number; season: number }) {
	return sqSeasonMatchesQuery(args)
		.innerJoin("GroupMatchMap", "GroupMatchMap.matchId", "GroupMatch.id")
		.select([
			// raw sums of comparisons: counts the maps won by each side of the match
			sql<number>`sum("GroupMatchMap"."winnerGroupId" = "OwnMember"."groupId")`.as(
				"ownScore",
			),
			sql<number>`sum("GroupMatchMap"."winnerGroupId" is not null and "GroupMatchMap"."winnerGroupId" != "OwnMember"."groupId")`.as(
				"opponentScore",
			),
		]);
}

/** One row per SendouQ match of the user's season, or of every season if none is given (those they have a `Skill` row for) with their group joined as `OwnMember`. */
function sqSeasonMatchesQuery({
	userId,
	season,
}: {
	userId: number;
	season?: number;
}) {
	return db
		.selectFrom("Skill")
		.innerJoin("GroupMatch", "GroupMatch.id", "Skill.groupMatchId")
		.innerJoin("GroupMember as OwnMember", (join) =>
			join
				.onRef("OwnMember.userId", "=", "Skill.userId")
				.on((eb) =>
					eb("OwnMember.groupId", "in", [
						eb.ref("GroupMatch.alphaGroupId"),
						eb.ref("GroupMatch.bravoGroupId"),
					]),
				),
		)
		.where("Skill.userId", "=", userId)
		.$if(typeof season === "number", (qb) =>
			qb.where("Skill.season", "=", season!),
		);
}

interface SeasonTournamentSet {
	tournamentMatchId: number;
	tournamentId: number;
	ownTeamId: number;
	playedAt: number;
}

/** One row per set the user played in the season's ranked tournaments (those they have a `Skill` row for). */
function tournamentSetsQuery({
	userId,
	season,
}: {
	userId: number;
	season: number;
}) {
	return db
		.selectFrom("TournamentMatchGameResultParticipant as Participant")
		.innerJoin(
			"TournamentMatchGameResult as GameResult",
			"GameResult.id",
			"Participant.matchGameResultId",
		)
		.innerJoin("TournamentMatch", "TournamentMatch.id", "GameResult.matchId")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select(({ fn }) => [
			"TournamentMatch.id as tournamentMatchId",
			"TournamentStage.tournamentId",
			"Participant.tournamentTeamId as ownTeamId",
			fn.max("GameResult.createdAt").as("playedAt"),
		])
		.where("Participant.userId", "=", userId)
		.where((eb) =>
			eb(
				"TournamentStage.tournamentId",
				"in",
				eb
					.selectFrom("Skill")
					.select("Skill.tournamentId")
					.where("Skill.userId", "=", userId)
					.where("Skill.season", "=", season)
					.where("Skill.tournamentId", "is not", null)
					.$narrowType<{ tournamentId: NotNull }>(),
			),
		)
		.groupBy("TournamentMatch.id");
}

/** Games of a tournament set won by either side, over every game since the user may have sat some out. Correlates on `tournamentSetsQuery` aliased `"TournamentSet"`. */
function tournamentSetGamesWonCount(
	eb: ExpressionBuilder<
		DB & { TournamentSet: SeasonTournamentSet },
		"TournamentSet"
	>,
	side: "own" | "opponent",
) {
	return eb
		.selectFrom("TournamentMatchGameResult as SetGame")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.whereRef("SetGame.matchId", "=", "TournamentSet.tournamentMatchId")
		.whereRef(
			"SetGame.winnerTeamId",
			side === "own" ? "=" : "!=",
			"TournamentSet.ownTeamId",
		)
		.$asScalar()
		.$notNull();
}
