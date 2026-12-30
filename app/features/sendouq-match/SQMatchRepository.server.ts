import { addHours, sub } from "date-fns";
import type {
	Expression,
	ExpressionBuilder,
	NotNull,
	SqlBool,
	Transaction,
} from "kysely";
import { sql } from "kysely";
import * as R from "remeda";
import { precompileSelect } from "~/db/precompiled-select";
import { db } from "~/db/sql";
import type { DB, Tables, TablesInsertable } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import * as Seasons from "~/features/mmr/core/Seasons";
import {
	CANCELED_MATCH_SEASON,
	SP_BASE,
	SP_PER_ORDINAL,
} from "~/features/mmr/mmr-constants";
import { identifierToUserIds } from "~/features/mmr/mmr-utils";
import type { TieredSkill } from "~/features/mmr/tiered.server";
import * as ScannerIngestRepository from "~/features/scanner-ingest/ScannerIngestRepository.server";
import { serializeMaplistSource } from "~/modules/tournament-map-list-generator/source";
import type { TournamentMapListMap } from "~/modules/tournament-map-list-generator/types";
import {
	databaseTimestampNow,
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	avoidsScreen,
	commonUserSelect,
	dateInTimeZoneSql,
	groupMemberOfSeasonSql,
	isGroupOfMatch,
	isInRoster,
	isMemberOfMatch,
	jsonArrayFrom,
	jsonObjectFrom,
	matchProfileWeapons,
	skillCountsAsSeasonSet,
	submittedImageUrl,
	tournamentLogoWithDefault,
} from "~/utils/kysely.server";
import { toDBBoolean } from "~/utils/sql";
import type { Unpacked } from "~/utils/types";
import { FULL_GROUP_SIZE } from "../sendouq/q-constants";
import { SendouQError } from "../sendouq/q-utils.server";
import * as SQGroupRepository from "../sendouq/SQGroupRepository.server";
import {
	MATCHES_PER_SEASONS_PAGE,
	type SeasonResultSource,
} from "../user-page/user-page-constants";
import * as RejoinVote from "./core/RejoinVote";
import * as SendouQMatch from "./core/SendouQMatch";
import * as SkillDifference from "./core/SkillDifference";
import { calculateMatchSkills } from "./core/skills.server";
import * as GroupMatchContinueVoteRepository from "./GroupMatchContinueVoteRepository.server";
import * as MatchSkillRepository from "./MatchSkillRepository.server";
import * as ReportedWeaponRepository from "./ReportedWeaponRepository.server";

const CHAT_ROOM_LIFESPAN_HOURS = 24;
/** Unfinished matches are resolved after a day, older ones are not worth looking for among every match ever made. */
const UNFINISHED_MATCH_LOOKBACK_DAYS = 30;

type FoundMatch = NonNullable<Awaited<ReturnType<typeof findById>>>;

interface UserSeason {
	userId: number;
	season: number;
}

interface SeasonResultsArgs extends UserSeason {
	source?: SeasonResultSource;
}

export async function exists(id: number) {
	const row = await db
		.selectFrom("GroupMatch")
		.select("id")
		.where("id", "=", id)
		.executeTakeFirst();

	return Boolean(row);
}

/** The match's chat room id, null when it has none or doesn't exist. */
export async function findChatRoomIdById(id: number) {
	const row = await db
		.selectFrom("GroupMatch")
		.select("chatRoomId")
		.where("id", "=", id)
		.executeTakeFirst();

	return row?.chatRoomId ?? null;
}

/** The chat rooms of the match and of both its groups, each group's with its members' user ids. */
export async function findChatRoomsById(id: number) {
	return db
		.selectFrom("GroupMatch")
		.select((eb) => [
			"GroupMatch.chatRoomId",
			groupChatRoom(eb, "GroupMatch.alphaGroupId").as("groupAlpha"),
			groupChatRoom(eb, "GroupMatch.bravoGroupId").as("groupBravo"),
		])
		.where("GroupMatch.id", "=", id)
		.$narrowType<{ groupAlpha: NotNull; groupBravo: NotNull }>()
		.executeTakeFirst();
}

function groupChatRoom(
	eb: ExpressionBuilder<DB, "GroupMatch">,
	groupIdRef: "GroupMatch.alphaGroupId" | "GroupMatch.bravoGroupId",
) {
	return jsonObjectFrom(
		eb
			.selectFrom("Group")
			.select((groupEb) => [
				"Group.chatRoomId",
				jsonArrayFrom(
					groupEb
						.selectFrom("GroupMember")
						.select("GroupMember.userId")
						.whereRef("GroupMember.groupId", "=", "Group.id"),
				).as("members"),
			])
			.where("Group.id", "=", eb.ref(groupIdRef)),
	);
}

/** Matches owning the given chat rooms, with both groups' members' user ids. */
export async function findAllByChatRoomIds(chatRoomIds: number[]) {
	return db
		.selectFrom("GroupMatch")
		.select((eb) => [
			"GroupMatch.id",
			"GroupMatch.chatRoomId",
			jsonArrayFrom(
				eb
					.selectFrom("GroupMember")
					.select("GroupMember.userId")
					.where(isMemberOfMatch),
			).as("members"),
		])
		.where("GroupMatch.chatRoomId", "in", chatRoomIds)
		.$narrowType<{ chatRoomId: NotNull }>()
		.execute();
}

/** Just enough of a match to tell still being played apart from over and which game is on, for the header status. */
export async function findLiveStateById(id: number) {
	return db
		.selectFrom("GroupMatch")
		.select((eb) => [
			isLockedSubquery(eb, id).as("isLocked"),
			isCanceledSubquery(eb, id).as("isCanceled"),
			"GroupMatch.alphaGroupId",
			"GroupMatch.bravoGroupId",
			jsonArrayFrom(
				eb
					.selectFrom("GroupMatchMap")
					.select("GroupMatchMap.winnerGroupId")
					.where("GroupMatchMap.matchId", "=", id)
					.orderBy("GroupMatchMap.index", "asc"),
			).as("mapList"),
		])
		.where("GroupMatch.id", "=", id)
		.executeTakeFirst();
}

const matchByIdQuery = precompileSelect(({ id }: { id: number }) =>
	db
		.selectFrom("GroupMatch")
		.select((eb) => [
			"GroupMatch.id",
			"GroupMatch.createdAt",
			"GroupMatch.confirmedAt",
			"GroupMatch.confirmedByUserId",
			"GroupMatch.chatRoomId",
			"GroupMatch.cancelRequestedByUserId",
			"GroupMatch.cancelAcceptedByUserId",
			"GroupMatch.noScreen",

			isLockedSubquery(eb, id).as("isLocked"),
			isCanceledSubquery(eb, id).as("isCanceled"),
			jsonArrayFrom(
				eb
					.selectFrom("GroupMatchMap")
					.select([
						"GroupMatchMap.id",
						"GroupMatchMap.mode",
						"GroupMatchMap.stageId",
						"GroupMatchMap.source",
						"GroupMatchMap.winnerGroupId",
						"GroupMatchMap.reportedAt",
						"GroupMatchMap.reportedByUserId",
					])
					.where("GroupMatchMap.matchId", "=", id)
					.orderBy("GroupMatchMap.index", "asc"),
			).as("mapList"),
			jsonArrayFrom(
				eb
					.selectFrom("Skill")
					.select([
						"Skill.userId",
						"Skill.identifier",
						"Skill.ordinal",
						previousSkillColumn("ordinal").as("previousOrdinal"),
						previousSkillColumn("matchesCount").as("previousMatchesCount"),
					])
					.where("Skill.groupMatchId", "=", id)
					.where("Skill.season", "!=", CANCELED_MATCH_SEASON),
			).as("skills"),
			groupWithTeamAndMembers(eb, "GroupMatch.alphaGroupId").as("groupAlpha"),
			groupWithTeamAndMembers(eb, "GroupMatch.bravoGroupId").as("groupBravo"),
		])
		.where("GroupMatch.id", "=", id)
		.$narrowType<{
			groupAlpha: NotNull;
			groupBravo: NotNull;
		}>(),
);

export async function findById(id: number) {
	const result = await matchByIdQuery.executeTakeFirst({ id });

	if (!result) return null;

	invariant(result.groupAlpha, `Group alpha not found for match ${id}`);
	invariant(result.groupBravo, `Group bravo not found for match ${id}`);

	return {
		...R.omit(result, ["skills"]),
		skillDifferences: skillDifferences(result),
	};
}

/**
 * The rating each of a match's `Skill` rows replaced, read off the row that most recently
 * preceded it for the same player or roster in the same season. `null` when the match produced
 * the season's first rating for them.
 */
function previousSkillColumn(column: "ordinal" | "matchesCount") {
	// the two are kept apart rather than joined on `is`, so that each can be an equality
	// the season's `userId` and `identifier` indexes serve
	const previous = (of: "userId" | "identifier") =>
		sql`(
			select ${sql.ref(`previous.${column}`)}
			from "Skill" as "previous"
			where ${sql.ref(`previous.${of}`)} = ${sql.ref(`Skill.${of}`)}
				and "previous"."season" = "Skill"."season"
				and "previous"."id" < "Skill"."id"
			order by "previous"."id" desc
			limit 1
		)`;

	return sql<number | null>`case
		when "Skill"."userId" is not null then ${previous("userId")}
		else ${previous("identifier")}
	end`;
}

/**
 * What a finished match did to the SP of everyone who played it, keyed the way the match page
 * reads it. Empty while the match has no ratings yet, so before it is finalized or when canceled.
 */
function skillDifferences(match: {
	skills: Array<
		SkillDifference.RatingChange &
			Pick<Tables["Skill"], "userId" | "identifier">
	>;
	groupAlpha: { id: number; members: Array<{ id: number }> };
	groupBravo: { id: number; members: Array<{ id: number }> };
}) {
	const users: Record<number, SkillDifference.UserSkillDifference> = {};
	const groups: Record<number, SkillDifference.GroupSkillDifference> = {};

	for (const skill of match.skills) {
		if (skill.userId !== null) {
			users[skill.userId] = SkillDifference.forUser(skill);
			continue;
		}
		if (!skill.identifier) continue;

		// a roster is identified by its members rather than by its group, so it is matched
		// back to one of the two through a member the two cannot share
		const rosterUserIds = identifierToUserIds(skill.identifier);
		const group = [match.groupAlpha, match.groupBravo].find((candidate) =>
			candidate.members.some((member) => rosterUserIds.includes(member.id)),
		);
		if (!group) continue;

		groups[group.id] = SkillDifference.forGroup(skill);
	}

	return { users, groups };
}

/** Whether the match's skills have been calculated, i.e. it can no longer be edited. */
function isLockedSubquery(
	eb: ExpressionBuilder<DB, "GroupMatch">,
	matchId: number | Expression<number>,
) {
	return eb.exists(
		eb
			.selectFrom("Skill")
			.select("Skill.id")
			.where("Skill.groupMatchId", "=", matchId),
	);
}

/** The match's cancel reports with their author and nominated players, requester's first (it always has the smaller id). */
function cancelReportsWithNominees(groupMatchId: Expression<number>) {
	return jsonArrayFrom(
		db
			.selectFrom("GroupMatchCancelReport")
			.innerJoin(
				"User as Author",
				"Author.id",
				"GroupMatchCancelReport.authorUserId",
			)
			.select((innerEb) => [
				"GroupMatchCancelReport.reason",
				"Author.username as authorUsername",
				jsonArrayFrom(
					innerEb
						.selectFrom("GroupMatchCancelReportPlayer")
						.innerJoin("User", "User.id", "GroupMatchCancelReportPlayer.userId")
						.select(["User.id", "User.username"])
						.whereRef(
							"GroupMatchCancelReportPlayer.cancelReportId",
							"=",
							"GroupMatchCancelReport.id",
						)
						.orderBy("User.username", "asc"),
				).as("nominatedPlayers"),
			])
			.where("GroupMatchCancelReport.groupMatchId", "=", groupMatchId)
			.orderBy("GroupMatchCancelReport.id", "asc"),
	);
}

function isCanceledSubquery(
	eb: ExpressionBuilder<DB, "GroupMatch">,
	matchId: number,
) {
	return eb.exists(
		eb
			.selectFrom("Skill")
			.select("Skill.id")
			.where("Skill.groupMatchId", "=", matchId)
			.where("Skill.season", "=", CANCELED_MATCH_SEASON),
	);
}

function groupWithTeamAndMembers(
	eb: ExpressionBuilder<DB, "GroupMatch">,
	groupIdRef: "GroupMatch.alphaGroupId" | "GroupMatch.bravoGroupId",
) {
	return jsonObjectFrom(
		eb
			.selectFrom("Group")
			.select((groupEb) => [
				"Group.id",
				"Group.chatRoomId",
				"Group.matchmade",
				"Group.tierName",
				"Group.tierIsPlus",
				jsonObjectFrom(
					groupEb
						.selectFrom("AllTeam")
						.select((teamEb) => [
							"AllTeam.id",
							"AllTeam.name",
							"AllTeam.customUrl",
							"AllTeam.mapModePreferences",
							submittedImageUrl(teamEb.ref("AllTeam.avatarImgId")).as(
								"avatarUrl",
							),
						])
						.where("AllTeam.id", "=", groupEb.ref("Group.teamId")),
				).as("team"),
				jsonArrayFrom(
					groupEb
						.selectFrom("GroupMember")
						.innerJoin("User", "User.id", "GroupMember.userId")
						.leftJoin("GroupMatchContinueVote", (join) =>
							join
								.onRef(
									"GroupMember.userId",
									"=",
									"GroupMatchContinueVote.userId",
								)
								.onRef(
									"GroupMember.groupId",
									"=",
									"GroupMatchContinueVote.groupId",
								),
						)
						.select((arrayEb) => [
							...commonUserSelect(arrayEb),
							"GroupMember.tierName",
							"GroupMember.tierIsPlus",
							"User.inGameName",
							avoidsScreen().as("noScreen"),
							matchProfileWeapons(arrayEb).as("weapons"),
							"User.mapModePreferences",
							"GroupMatchContinueVote.isContinuing",
							arrayEb
								.selectFrom("UserFriendCode")
								.select("UserFriendCode.friendCode")
								.whereRef("UserFriendCode.userId", "=", "User.id")
								.orderBy("UserFriendCode.createdAt", "desc")
								.limit(1)
								.as("friendCode"),
						])
						.whereRef("GroupMember.groupId", "=", groupIdRef)
						.orderBy("GroupMember.userId", "asc"),
				).as("members"),
			])
			.where("Group.id", "=", eb.ref(groupIdRef)),
	);
}

/** Page count of a user's season results, counting SendouQ matches, ranked tournaments or both per `source`. */
export async function countSeasonResultPagesByUserId(
	args: SeasonResultsArgs,
): Promise<number> {
	const row = await db
		.selectFrom("Skill")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.where((eb) => isSeasonResult(eb, args))
		.executeTakeFirstOrThrow();

	return Math.ceil(row.count / MATCHES_PER_SEASONS_PAGE);
}

/** The user's Skill rows of the season that are results of `source`. */
const isSeasonResult = (
	eb: ExpressionBuilder<DB, "Skill">,
	{ userId, season, source = "ALL" }: SeasonResultsArgs,
) =>
	eb.and([
		eb("Skill.userId", "=", userId),
		eb("Skill.season", "=", season),
		skillCountsAsSeasonSet(eb, userId),
		isOfSeasonResultSource(eb, source),
	]);

const isOfSeasonResultSource = (
	eb: ExpressionBuilder<DB, "Skill">,
	source: SeasonResultSource,
) => {
	if (source === "SENDOUQ") return eb("Skill.groupMatchId", "is not", null);
	if (source === "TOURNAMENT") return eb("Skill.tournamentId", "is not", null);

	return eb.and([]);
};

const tournamentResultsSubQuery = (
	eb: ExpressionBuilder<DB, "Skill">,
	userId: number,
) =>
	eb
		.selectFrom("TournamentResult")
		.innerJoin(
			"CalendarEvent",
			"TournamentResult.tournamentId",
			"CalendarEvent.tournamentId",
		)
		.innerJoin(
			"CalendarEventDate",
			"CalendarEvent.id",
			"CalendarEventDate.eventId",
		)
		.select((resultEb) => [
			"TournamentResult.setResults",
			"TournamentResult.tournamentId",
			"TournamentResult.tournamentTeamId",
			"TournamentResult.placement",
			"TournamentResult.participantCount",
			"CalendarEventDate.startsAt as tournamentStartTime",
			"CalendarEvent.name as tournamentName",
			tournamentLogoWithDefault(resultEb).as("logoUrl"),
			jsonArrayFrom(
				resultEb
					.selectFrom("TournamentResult as TeammateResult")
					.innerJoin("User", "User.id", "TeammateResult.userId")
					.select((teammateEb) => commonUserSelect(teammateEb))
					.whereRef(
						"TeammateResult.tournamentTeamId",
						"=",
						"TournamentResult.tournamentTeamId",
					),
			).as("teamMembers"),
		])
		.whereRef("TournamentResult.tournamentId", "=", "Skill.tournamentId")
		.where("TournamentResult.userId", "=", userId);

const groupMatchResultsSubQuery = (eb: ExpressionBuilder<DB, "Skill">) => {
	const groupMembersSubQuery = (
		matchEb: ExpressionBuilder<DB, "GroupMatch">,
		side: "alpha" | "bravo",
	) =>
		jsonArrayFrom(
			matchEb
				.selectFrom("GroupMember")
				.innerJoin("User", "GroupMember.userId", "User.id")
				.select((memberEb) => commonUserSelect(memberEb))
				.whereRef(
					"GroupMember.groupId",
					"=",
					side === "alpha"
						? "GroupMatch.alphaGroupId"
						: "GroupMatch.bravoGroupId",
				)
				.orderBy("GroupMember.createdAt", "asc")
				.orderBy("GroupMember.userId", "asc"),
		);

	return eb
		.selectFrom("GroupMatch")
		.innerJoin(
			"Group as AlphaGroup",
			"AlphaGroup.id",
			"GroupMatch.alphaGroupId",
		)
		.innerJoin(
			"Group as BravoGroup",
			"BravoGroup.id",
			"GroupMatch.bravoGroupId",
		)
		.select((innerEb) => [
			"GroupMatch.id",
			"GroupMatch.alphaGroupId",
			"GroupMatch.bravoGroupId",
			"AlphaGroup.tierName as alphaTierName",
			"AlphaGroup.tierIsPlus as alphaTierIsPlus",
			"BravoGroup.tierName as bravoTierName",
			"BravoGroup.tierIsPlus as bravoTierIsPlus",
			groupMembersSubQuery(innerEb, "alpha").as("groupAlphaMembers"),
			groupMembersSubQuery(innerEb, "bravo").as("groupBravoMembers"),
			jsonArrayFrom(
				innerEb
					.selectFrom("GroupMatchMap")
					.select("GroupMatchMap.winnerGroupId")
					.whereRef("GroupMatchMap.matchId", "=", "GroupMatch.id"),
			).as("maps"),
		])
		.whereRef("Skill.groupMatchId", "=", "GroupMatch.id");
};

export type SeasonGroupMatch = Extract<
	Unpacked<Unpacked<ReturnType<typeof findSeasonResultsByUserId>>>,
	{ type: "GROUP_MATCH" }
>["groupMatch"];

export type SeasonTournamentResult = Extract<
	Unpacked<Unpacked<ReturnType<typeof findSeasonResultsByUserId>>>,
	{ type: "TOURNAMENT_RESULT" }
>["tournamentResult"];

/** SP of an openskill ordinal, matching `ordinalToSp` down to its rounding. */
const spOf = (ordinal: Expression<number>) =>
	sql<number>`round(${ordinal} * ${sql.lit(SP_PER_ORDINAL)} + ${sql.lit(SP_BASE)}, 2)`;

/**
 * SP of a roster's rating, or `null` while the roster is not yet ranked and so has
 * no SP to show. Reads `matchesCount` and `ordinal` off the `rosterSkill` selection.
 */
const rosterSp = sql<
	number | null
>`case when ${sql.ref("rosterSkill.matchesCount")} >= ${sql.lit(MATCHES_COUNT_NEEDED_FOR_LEADERBOARD)}
		then ${spOf(sql.ref("rosterSkill.ordinal"))}
	end`;

/**
 * The SP a rating change was worth, or `null` while the rating is still being calculated and so
 * has never been shown. Reads the columns {@link previousRatingColumns} adds, plus `ordinal`.
 */
const spDiffOf = (of: "userSkill" | "rosterSkill") =>
	sql<
		number | null
	>`case when ${sql.ref(`${of}.previousMatchesCount`)} >= ${sql.lit(MATCHES_COUNT_NEEDED_FOR_LEADERBOARD)}
			then round(${spOf(sql.ref(`${of}.ordinal`))} - ${spOf(sql.ref(`${of}.previousOrdinal`))}, 2)
		end`;

/**
 * Season's Skill rows partitioned by `partitionBy`, each carrying the rating it replaced. SendouQ
 * rows are included too, since a tournament rating's predecessor is just as often a SendouQ set.
 */
const previousRatingColumns = (
	eb: ExpressionBuilder<DB, "Skill">,
	partitionBy: "Skill.userId" | "Skill.identifier",
) =>
	[
		eb.fn
			.agg<number | null>("lag", [eb.ref("Skill.ordinal")])
			.over((ob) => ob.partitionBy(partitionBy).orderBy("Skill.id"))
			.as("previousOrdinal"),
		eb.fn
			.agg<number | null>("lag", [eb.ref("Skill.matchesCount")])
			.over((ob) => ob.partitionBy(partitionBy).orderBy("Skill.id"))
			.as("previousMatchesCount"),
	] as const;

/** User's Skill rows of the season, each carrying the rating it replaced. */
const userSeasonSkills = ({ userId, season }: UserSeason) =>
	db
		.selectFrom("Skill")
		.select((eb) => [
			"Skill.id",
			"Skill.ordinal",
			...previousRatingColumns(eb, "Skill.userId"),
		])
		.where("Skill.userId", "=", userId)
		.where("Skill.season", "=", season);

/** When a season set was played. Older Skill rows lack `createdAt`, so the match's or tournament's start stands in. */
const seasonSetPlayedAt = (eb: ExpressionBuilder<DB, "Skill">) =>
	eb.fn
		.coalesce(
			"Skill.createdAt",
			eb
				.selectFrom("GroupMatch")
				.select("GroupMatch.createdAt")
				.whereRef("GroupMatch.id", "=", "Skill.groupMatchId"),
			eb
				.selectFrom("CalendarEventDate")
				.innerJoin(
					"CalendarEvent",
					"CalendarEvent.id",
					"CalendarEventDate.eventId",
				)
				.select(({ fn }) => fn.min("CalendarEventDate.startsAt").as("startsAt"))
				.whereRef("CalendarEvent.tournamentId", "=", "Skill.tournamentId"),
		)
		.$castTo<number>();

/** A page of a user's season results, SendouQ matches, ranked tournaments or both per `source`. */
export async function findSeasonResultsByUserId({
	userId,
	season,
	page = 1,
	source = "ALL",
}: SeasonResultsArgs & { page: number }) {
	const rows = await seasonResultsQueries[source].execute({
		userId,
		season,
		offset: MATCHES_PER_SEASONS_PAGE * (page - 1),
	});

	return rows
		.map((row) => {
			if (row.groupMatch) {
				return {
					type: "GROUP_MATCH" as const,
					id: row.id,
					createdAt: row.createdAt,
					groupMatch: {
						...R.omit(row.groupMatch, [
							"maps",
							"alphaTierName",
							"alphaTierIsPlus",
							"bravoTierName",
							"bravoTierIsPlus",
						]),
						alphaTier: SendouQMatch.groupTier({
							tierName: row.groupMatch.alphaTierName,
							tierIsPlus: row.groupMatch.alphaTierIsPlus,
						}),
						bravoTier: SendouQMatch.groupTier({
							tierName: row.groupMatch.bravoTierName,
							tierIsPlus: row.groupMatch.bravoTierIsPlus,
						}),
						// null while the rating is still being calculated and so has never been
						// shown, which is the case expression spDiffOf builds
						spDiff: row.spDiff,
						score: row.groupMatch.maps.reduce(
							(acc, cur) => [
								acc[0] +
									(cur.winnerGroupId === row.groupMatch!.alphaGroupId ? 1 : 0),
								acc[1] +
									(cur.winnerGroupId === row.groupMatch!.bravoGroupId ? 1 : 0),
							],
							[0, 0],
						),
					},
				};
			}

			if (row.tournamentResult) {
				return {
					type: "TOURNAMENT_RESULT" as const,
					id: row.id,
					createdAt: row.createdAt,
					tournamentResult: {
						...row.tournamentResult,
						spDiff: row.spDiff,
						teamSp: row.teamSp,
						teamSpDiff: row.teamSpDiff,
					},
				};
			}

			// Skills from dropped teams without tournament results - skip these
			return null;
		})
		.filter((result) => result !== null);
}

const seasonResultsQuery = (source: SeasonResultSource) =>
	precompileSelect(
		({ userId, season, offset }: UserSeason & { offset: number }) =>
			db
				.with("userSkill", () => userSeasonSkills({ userId, season }))
				.with("rosterSkill", (cte) =>
					cte
						.selectFrom("Skill")
						.select((eb) => [
							"Skill.id",
							"Skill.tournamentId",
							"Skill.ordinal",
							"Skill.matchesCount",
							...previousRatingColumns(eb, "Skill.identifier"),
						])
						.where("Skill.season", "=", season)
						// every rating of the rosters, not only the tournament ones, as a rating's predecessor can be from SendouQ
						.where("Skill.identifier", "in", (eb) =>
							eb
								.selectFrom("Skill as Own")
								.innerJoin(
									"Skill as Roster",
									"Roster.tournamentId",
									"Own.tournamentId",
								)
								.select("Roster.identifier")
								.where("Own.userId", "=", userId)
								.where("Own.season", "=", season)
								.where((rosterEb) =>
									isInRoster(rosterEb.ref("Roster.identifier"), userId),
								),
						),
				)
				.with("tournamentRosterSkill", (cte) =>
					cte
						.selectFrom("rosterSkill")
						.select((eb) => [
							"rosterSkill.tournamentId",
							rosterSp.as("teamSp"),
							spDiffOf("rosterSkill").as("teamSpDiff"),
							// a user plays for several rosters when their team subbed mid-tournament,
							// in which case the roster they played the most sets with is theirs.
							// note the ranking happens over every roster and not only the ranked ones,
							// so that an unranked roster of theirs still wins and simply shows nothing
							eb.fn
								.agg<number>("row_number")
								.over((ob) =>
									ob
										.partitionBy("rosterSkill.tournamentId")
										.orderBy(
											sql<number>`${sql.ref("rosterSkill.matchesCount")} - coalesce(${sql.ref("rosterSkill.previousMatchesCount")}, 0)`,
											"desc",
										)
										.orderBy("rosterSkill.id", "desc"),
								)
								.as("rosterRank"),
						])
						.where("rosterSkill.tournamentId", "is not", null),
				)
				.selectFrom("Skill")
				.innerJoin("userSkill", "userSkill.id", "Skill.id")
				.leftJoin("tournamentRosterSkill", (join) =>
					join
						.onRef(
							"tournamentRosterSkill.tournamentId",
							"=",
							"Skill.tournamentId",
						)
						.on("tournamentRosterSkill.rosterRank", "=", 1),
				)
				.select((eb) => [
					"Skill.id",
					seasonSetPlayedAt(eb).as("createdAt"),
					spDiffOf("userSkill").as("spDiff"),
					"tournamentRosterSkill.teamSp",
					"tournamentRosterSkill.teamSpDiff",
					jsonObjectFrom(tournamentResultsSubQuery(eb, userId)).as(
						"tournamentResult",
					),
					jsonObjectFrom(groupMatchResultsSubQuery(eb)).as("groupMatch"),
				])
				.where((eb) => isSeasonResult(eb, { userId, season, source }))
				.limit(MATCHES_PER_SEASONS_PAGE)
				.offset(offset)
				.orderBy("Skill.id", "desc"),
	);

const seasonResultsQueries: Record<
	SeasonResultSource,
	ReturnType<typeof seasonResultsQuery>
> = {
	ALL: seasonResultsQuery("ALL"),
	SENDOUQ: seasonResultsQuery("SENDOUQ"),
	TOURNAMENT: seasonResultsQuery("TOURNAMENT"),
};

/**
 * Summary of each of the given days (`yyyy-MM-dd` in `timeZone`, UTC by default, ascending) a user played season sets on, SendouQ matches,
 * ranked tournaments or both per `source`. The SP change is `null` when every change of the day was made while the
 * rating was still being calculated and so never shown.
 */
export async function findSeasonDaySummariesByUserId({
	userId,
	season,
	source,
	dates,
	timeZone = "UTC",
}: SeasonResultsArgs & { dates: string[]; timeZone?: string }) {
	const playedOn = (eb: ExpressionBuilder<DB, "Skill">) =>
		dateInTimeZoneSql(seasonSetPlayedAt(eb), {
			timeZone,
			during: Seasons.nthToReportingDateRange(season),
		});

	return db
		.with("userSkill", () => userSeasonSkills({ userId, season }))
		.with("daySet", (cte) =>
			cte
				.selectFrom("Skill")
				.innerJoin("userSkill", "userSkill.id", "Skill.id")
				.select((eb) => [
					playedOn(eb).as("date"),
					"Skill.groupMatchId",
					"Skill.tournamentId",
					spDiffOf("userSkill").as("spDiff"),
					groupMatchMapBalance(eb, userId).as("mapBalance"),
				])
				.where((eb) => isSeasonResult(eb, { userId, season, source }))
				.where((eb) => eb(playedOn(eb), "in", dates)),
		)
		.selectFrom("daySet")
		.select(({ fn, eb }) => [
			"daySet.date",
			fn.count<number>("daySet.groupMatchId").as("setsCount"),
			fn
				.sum<number>(
					eb.case().when("daySet.mapBalance", ">", 0).then(1).else(0).end(),
				)
				.as("setWins"),
			fn
				.sum<number>(
					eb.case().when("daySet.mapBalance", "<", 0).then(1).else(0).end(),
				)
				.as("setLosses"),
			fn.count<number>("daySet.tournamentId").as("tournamentsCount"),
			fn.sum<number | null>("daySet.spDiff").as("spDiff"),
		])
		.groupBy("daySet.date")
		.orderBy("daySet.date", "asc")
		.execute();
}

/** Maps the user's group won minus the ones it lost of a SendouQ set, `null` for a tournament. */
const groupMatchMapBalance = (
	eb: ExpressionBuilder<DB, "Skill">,
	userId: number,
) =>
	eb
		.selectFrom("GroupMatchMap")
		.innerJoin("GroupMatch", "GroupMatch.id", "GroupMatchMap.matchId")
		.innerJoin("GroupMember", (join) =>
			join.on("GroupMember.userId", "=", userId).on(isMemberOfMatch),
		)
		.select(({ fn, eb: mapEb }) =>
			fn
				.sum<number>(
					mapEb
						.case()
						.when(
							"GroupMatchMap.winnerGroupId",
							"=",
							mapEb.ref("GroupMember.groupId"),
						)
						.then(1)
						.else(-1)
						.end(),
				)
				.as("mapBalance"),
		)
		.whereRef("GroupMatchMap.matchId", "=", "Skill.groupMatchId")
		.where("GroupMatchMap.winnerGroupId", "is not", null);

export async function findSeasonCanceledMatchesByUserId({
	userId,
	season,
}: UserSeason) {
	const { starts, ends } = Seasons.nthToReportingDateRange(season);

	return db
		.selectFrom("GroupMember")
		.innerJoin("Group", "GroupMember.groupId", "Group.id")
		.innerJoin("GroupMatch", (join) => join.on(isGroupOfMatch))
		.innerJoin("Skill", (join) =>
			join
				.onRef("GroupMatch.id", "=", "Skill.groupMatchId")
				.on("Skill.season", "=", CANCELED_MATCH_SEASON),
		)
		.select((eb) => [
			"GroupMatch.id",
			"GroupMatch.createdAt",
			cancelReportsWithNominees(eb.ref("GroupMatch.id")).as("cancelReports"),
		])
		.where("GroupMember.userId", "=", userId)
		.where(groupMemberOfSeasonSql(season))
		.where("GroupMatch.createdAt", ">=", dateToDatabaseTimestamp(starts))
		.where("GroupMatch.createdAt", "<=", dateToDatabaseTimestamp(ends))
		.orderBy("GroupMatch.createdAt", "desc")
		.execute();
}

/**
 * The season's users nominated as a cause in the most finalized canceled matches, most first.
 * A match counts once per user even when both teams nominated them. Each comes with the
 * latest cancel report naming them.
 */
export function findTopCancelNominatedUsers({
	season,
	limit,
}: {
	season: number;
	limit: number;
}) {
	const { starts, ends } = Seasons.nthToReportingDateRange(season);

	return db
		.with("Nomination", (qb) =>
			qb
				.selectFrom("GroupMatchCancelReportPlayer")
				.innerJoin(
					"GroupMatchCancelReport",
					"GroupMatchCancelReport.id",
					"GroupMatchCancelReportPlayer.cancelReportId",
				)
				.innerJoin(
					"GroupMatch",
					"GroupMatch.id",
					"GroupMatchCancelReport.groupMatchId",
				)
				.innerJoin("Skill", (join) =>
					join
						.onRef("Skill.groupMatchId", "=", "GroupMatch.id")
						.on("Skill.season", "=", CANCELED_MATCH_SEASON),
				)
				.select((eb) => [
					"GroupMatchCancelReportPlayer.userId",
					eb.fn
						.count<number>("GroupMatchCancelReport.groupMatchId")
						.distinct()
						.as("cancelCount"),
					eb.fn.max<number>("GroupMatchCancelReport.id").as("latestReportId"),
				])
				.where("GroupMatch.createdAt", ">=", dateToDatabaseTimestamp(starts))
				.where("GroupMatch.createdAt", "<=", dateToDatabaseTimestamp(ends))
				.groupBy("GroupMatchCancelReportPlayer.userId")
				.orderBy("cancelCount", "desc")
				.orderBy("latestReportId", "desc")
				.limit(limit),
		)
		.selectFrom("Nomination")
		.innerJoin("User", "User.id", "Nomination.userId")
		.innerJoin(
			"GroupMatchCancelReport",
			"GroupMatchCancelReport.id",
			"Nomination.latestReportId",
		)
		.select((eb) => [
			...commonUserSelect(eb),
			"Nomination.cancelCount",
			"GroupMatchCancelReport.reason as latestReason",
			"GroupMatchCancelReport.groupMatchId as latestMatchId",
			"GroupMatchCancelReport.createdAt as latestReportedAt",
		])
		.orderBy("Nomination.cancelCount", "desc")
		.orderBy("Nomination.latestReportId", "desc")
		.execute();
}

/**
 * The latest finalized cancellations the teams agreed on (staff cancels have no reports and are
 * left out), last finalized first, with both teams' cancel reports, requester's first. `since`
 * keeps the ones finalized from then on, `limit` caps how many are returned.
 */
export function findRecentFinalizedCancels({
	limit,
	since,
}: {
	limit?: number;
	since?: Date;
}) {
	return db
		.with("Canceled", (qb) =>
			qb
				.selectFrom("GroupMatchCancelReport")
				.innerJoin("Skill", (join) =>
					join
						.onRef(
							"Skill.groupMatchId",
							"=",
							"GroupMatchCancelReport.groupMatchId",
						)
						.on("Skill.season", "=", CANCELED_MATCH_SEASON),
				)
				.select((eb) => [
					"GroupMatchCancelReport.groupMatchId",
					eb.fn.max<number>("GroupMatchCancelReport.id").as("latestReportId"),
					eb.fn
						.max<number>("GroupMatchCancelReport.createdAt")
						.as("canceledAt"),
				])
				.$if(since !== undefined, (sinceQb) =>
					sinceQb.where(
						"GroupMatchCancelReport.createdAt",
						">=",
						dateToDatabaseTimestamp(since!),
					),
				)
				.groupBy("GroupMatchCancelReport.groupMatchId")
				.orderBy("latestReportId", "desc")
				.$if(limit !== undefined, (limitQb) => limitQb.limit(limit!)),
		)
		.selectFrom("Canceled")
		.select((eb) => [
			"Canceled.groupMatchId as id",
			"Canceled.canceledAt",
			cancelReportsWithNominees(eb.ref("Canceled.groupMatchId")).as(
				"cancelReports",
			),
		])
		.orderBy("Canceled.latestReportId", "desc")
		.execute();
}

/** Creates a match between two groups, resolving its ready check in the same transaction; only seeds and tests leave `readyCheckId` out. */
export function insert({
	alphaGroupId,
	bravoGroupId,
	mapList,
	tiers,
	readyCheckId,
}: {
	alphaGroupId: number;
	bravoGroupId: number;
	mapList: TournamentMapListMap[];
	/** Tiers the two groups and their members hold as the match starts, snapshotted on them. */
	tiers: MatchTiers;
	readyCheckId?: number;
}) {
	return db.transaction().execute(async (trx) => {
		const existingMatch = await trx
			.selectFrom("GroupMatch")
			.select(["id"])
			.where((eb) =>
				eb.or([
					eb("alphaGroupId", "in", [alphaGroupId, bravoGroupId]),
					eb("bravoGroupId", "in", [alphaGroupId, bravoGroupId]),
				]),
			)
			.executeTakeFirst();

		if (existingMatch) {
			throw new SendouQError("Can't leave group when already in a match");
		}

		const memberPreferringNoScreen = await trx
			.selectFrom("GroupMember")
			.innerJoin("User", "User.id", "GroupMember.userId")
			.select("User.id")
			.where("GroupMember.groupId", "in", [alphaGroupId, bravoGroupId])
			.where(avoidsScreen(), "=", 1)
			.executeTakeFirst();

		const chatRoom = await ChatRepository.insertRoom(
			{
				type: "SQ_MATCH",
				expiresAt: addHours(new Date(), CHAT_ROOM_LIFESPAN_HOURS),
			},
			trx,
		);

		const match = await trx
			.insertInto("GroupMatch")
			.values({
				alphaGroupId,
				bravoGroupId,
				chatRoomId: chatRoom.id,
				noScreen: toDBBoolean(Boolean(memberPreferringNoScreen)),
			})
			.returningAll()
			.executeTakeFirstOrThrow();

		await trx
			.insertInto("GroupMatchMap")
			.values(
				mapList.map((map, i) => ({
					matchId: match.id,
					index: i,
					mode: map.mode,
					stageId: map.stageId,
					source: serializeMaplistSource(map.source),
				})),
			)
			.execute();

		await snapshotTiers(tiers, trx);

		for (const groupId of [alphaGroupId, bravoGroupId]) {
			await SQGroupRepository.syncTeamId(groupId, trx);
			// both groups are locked into this match, so anything pending is moot
			await SQGroupRepository.deleteLikesAndSuggestionsByGroupId(groupId, trx);
		}

		if (typeof readyCheckId === "number") {
			await SQGroupRepository.deleteReadyCheck(
				{ id: readyCheckId, markMissedMembers: false },
				trx,
			);
		}

		await validateCreatedMatch(trx, alphaGroupId, bravoGroupId);

		return match;
	});
}

export interface MatchTiers {
	groups: Array<{
		id: number;
		tier: TieredSkill["tier"];
		members: Array<{
			userId: number;
			/** `"CALCULATING"` when they have too few ranked sets of the season to have a tier. */
			tier: TieredSkill["tier"] | "CALCULATING";
		}>;
	}>;
}

/** Snapshots tiers on the groups and members: thresholds are percentiles of the live distribution, so recomputing later would show different tiers. */
async function snapshotTiers(tiers: MatchTiers, trx: Transaction<DB>) {
	for (const group of tiers.groups) {
		await trx
			.updateTable("Group")
			.set({
				tierName: group.tier.name,
				tierIsPlus: toDBBoolean(group.tier.isPlus),
			})
			.where("Group.id", "=", group.id)
			.execute();

		for (const member of group.members) {
			await trx
				.updateTable("GroupMember")
				.set(
					member.tier === "CALCULATING"
						? { tierName: "CALCULATING", tierIsPlus: 0 }
						: {
								tierName: member.tier.name,
								tierIsPlus: toDBBoolean(member.tier.isPlus),
							},
				)
				.where("GroupMember.groupId", "=", group.id)
				.where("GroupMember.userId", "=", member.userId)
				.execute();
		}
	}
}

async function validateCreatedMatch(
	trx: Transaction<DB>,
	alphaGroupId: number,
	bravoGroupId: number,
) {
	for (const groupId of [alphaGroupId, bravoGroupId]) {
		const members = await trx
			.selectFrom("GroupMember")
			.select("GroupMember.userId")
			.where("GroupMember.groupId", "=", groupId)
			.execute();

		if (members.length !== FULL_GROUP_SIZE) {
			throw new Error(`Group ${groupId} does not have full group members`);
		}

		const matches = await trx
			.selectFrom("GroupMatch")
			.select("GroupMatch.id")
			.where((eb) =>
				eb.or([
					eb("GroupMatch.alphaGroupId", "=", groupId),
					eb("GroupMatch.bravoGroupId", "=", groupId),
				]),
			)
			.execute();

		if (matches.length !== 1) {
			throw new Error(`Group ${groupId} is already in a match`);
		}
	}
}

/** @internal */
export async function lockMatchWithoutSkillChange(
	match: { id: number; chatRoomId: number | null },
	trx?: Transaction<DB>,
) {
	await (trx ?? db)
		.insertInto("Skill")
		.values({
			groupMatchId: match.id,
			identifier: null,
			mu: -1,
			season: CANCELED_MATCH_SEASON,
			sigma: -1,
			ordinal: -1,
			userId: null,
			matchesCount: 0,
			createdAt: databaseTimestampNow(),
		})
		.execute();
	await ChatRepository.updateRoomsInactive([match.chatRoomId], true, trx);
	await ReportedWeaponRepository.deleteByMatchId(match.id, trx);
}

export type CancelMatchResult = { status: "CANCEL_CONFIRMED" | "CANT_CANCEL" };

/** Staff cancel: locks the match with every map unplayed, overriding a pending cancel request. */
export async function staffCancelMatch(
	matchId: number,
): Promise<CancelMatchResult> {
	const reportedByUserId = actorId();
	const match = await findById(matchId);
	invariant(match, "Match not found");

	if (match.isLocked) {
		return { status: "CANT_CANCEL" };
	}

	await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("GroupMatchMap")
			.set({
				winnerGroupId: null,
				reportedAt: databaseTimestampNow(),
				reportedByUserId,
			})
			.where("matchId", "=", matchId)
			.execute();
		await setGroupsAsInactive(match, trx);
		await lockMatchWithoutSkillChange(match, trx);
		// a pending cancel request's report is one-sided, staff canceling overrides it
		await deleteCancelRequest(matchId, trx);
	});

	return { status: "CANCEL_CONFIRMED" };
}

export type RequestCancelResult =
	| { status: "REQUESTED" }
	| { status: "ALREADY_LOCKED" }
	| { status: "ALREADY_REQUESTED" };

export async function requestCancelMatch({
	matchId,
	requestedByUserId,
	reason,
	nominatedUserIds,
}: {
	matchId: number;
	requestedByUserId: number;
	reason: string;
	nominatedUserIds: number[];
}): Promise<RequestCancelResult> {
	const match = await findById(matchId);
	invariant(match, "Match not found");

	const requesterGroupId = findGroupOf(match, requestedByUserId)?.id;
	invariant(requesterGroupId, "Requester is not a member of any group");

	return db.transaction().execute<RequestCancelResult>(async (trx) => {
		const cancelState = await findLockState(matchId, trx);

		if (cancelState.isLocked) {
			return { status: "ALREADY_LOCKED" };
		}

		if (cancelState.cancelRequestedByUserId) {
			return { status: "ALREADY_REQUESTED" };
		}

		await trx
			.updateTable("GroupMatch")
			.set({ cancelRequestedByUserId: requestedByUserId })
			.where("id", "=", matchId)
			.execute();
		await insertCancelReport(
			{
				groupMatchId: matchId,
				groupId: requesterGroupId,
				authorUserId: requestedByUserId,
				reason,
				nominatedUserIds,
			},
			trx,
		);

		return { status: "REQUESTED" };
	});
}

export type AcceptCancelResult =
	| { status: "ACCEPTED" }
	| { status: "ALREADY_LOCKED" }
	| { status: "NO_CANCEL_REQUEST" }
	| { status: "NOT_ALLOWED" };

export async function acceptCancelMatch({
	matchId,
	acceptedByUserId,
	reason,
	nominatedUserIds,
}: {
	matchId: number;
	acceptedByUserId: number;
	reason: string;
	nominatedUserIds: number[];
}): Promise<AcceptCancelResult> {
	const match = await findById(matchId);
	invariant(match, "Match not found");

	const accepterGroupId = findGroupOf(match, acceptedByUserId)?.id;
	invariant(accepterGroupId, "Accepter is not a member of any group");

	return db.transaction().execute<AcceptCancelResult>(async (trx) => {
		const cancelState = await findLockState(matchId, trx);

		if (cancelState.isLocked) {
			return { status: "ALREADY_LOCKED" };
		}

		if (!cancelState.cancelRequestedByUserId) {
			return { status: "NO_CANCEL_REQUEST" };
		}

		const requesterGroupId = findGroupOf(
			match,
			cancelState.cancelRequestedByUserId,
		)?.id;
		invariant(requesterGroupId, "Requester is not a member of any group");

		if (accepterGroupId === requesterGroupId) {
			return { status: "NOT_ALLOWED" };
		}

		await setGroupsAsInactive(match, trx);
		await lockMatchWithoutSkillChange(match, trx);
		await trx
			.updateTable("GroupMatch")
			.set({ cancelAcceptedByUserId: acceptedByUserId })
			.where("id", "=", matchId)
			.execute();
		await insertCancelReport(
			{
				groupMatchId: matchId,
				groupId: accepterGroupId,
				authorUserId: acceptedByUserId,
				reason,
				nominatedUserIds,
			},
			trx,
		);

		await recordAgreedNominationNoVote(
			{
				match,
				requesterGroupId,
				accepterNominatedUserIds: nominatedUserIds,
			},
			trx,
		);

		return { status: "ACCEPTED" };
	});
}

export type RefuseCancelResult =
	| { status: "REFUSED" }
	| { status: "ALREADY_LOCKED" }
	| { status: "NO_CANCEL_REQUEST" }
	| { status: "NOT_ALLOWED" };

export async function refuseCancelMatch({
	matchId,
	refusedByUserId,
}: {
	matchId: number;
	refusedByUserId: number;
}): Promise<RefuseCancelResult> {
	const match = await findById(matchId);
	invariant(match, "Match not found");

	if (match.isLocked) {
		return { status: "ALREADY_LOCKED" };
	}

	if (!match.cancelRequestedByUserId) {
		return { status: "NO_CANCEL_REQUEST" };
	}

	const requesterGroupId = findGroupOf(
		match,
		match.cancelRequestedByUserId,
	)?.id;
	const refuserGroupId = findGroupOf(match, refusedByUserId)?.id;
	invariant(refuserGroupId, "Refuser is not a member of any group");

	if (refuserGroupId === requesterGroupId) {
		return { status: "NOT_ALLOWED" };
	}

	await db.transaction().execute((trx) => deleteCancelRequest(matchId, trx));

	return { status: "REFUSED" };
}

export type ReportMapWinnerResult =
	| { status: "MAP_REPORTED" }
	| { status: "MATCH_REPORTED" }
	| { status: "MATCH_FINALIZED" }
	| { status: "ALREADY_LOCKED" }
	| { status: "INVALID_WINNER" }
	| { status: "SCORE_DISAGREEMENT" }
	| { status: "STALE" };

export async function reportMapWinner({
	match,
	winnerId,
	reportedByUserId,
	reportedCount,
	confirmingReportedAt,
	isStaffReport,
}: {
	/** As it is right now: what the report leads to is decided from it. */
	match: FoundMatch;
	winnerId: number;
	reportedByUserId: number;
	reportedCount: number;
	confirmingReportedAt?: number;
	isStaffReport?: boolean;
}): Promise<ReportMapWinnerResult> {
	if (match.isLocked) {
		return { status: "ALREADY_LOCKED" };
	}

	if (winnerId !== match.groupAlpha.id && winnerId !== match.groupBravo.id) {
		return { status: "INVALID_WINNER" };
	}

	const { mapsToWin, alphaWins, bravoWins, isDecisive } =
		SendouQMatch.score(match);

	const actualReportedCount = match.mapList.filter(
		(m) => m.winnerGroupId !== null,
	).length;

	if (isDecisive) {
		// one behind = the other team reported the deciding map at the same time
		const isReportFromBeforeDecidingMap =
			reportedCount === actualReportedCount - 1;
		if (
			reportedCount !== actualReportedCount &&
			!isReportFromBeforeDecidingMap
		) {
			return { status: "STALE" };
		}

		return handleMatchConfirmation({
			match,
			winnerId,
			reportedByUserId,
			confirmingReportedAt,
			isStaffReport,
		});
	}

	if (actualReportedCount !== reportedCount) {
		return { status: "STALE" };
	}

	const currentMap = match.mapList.find((m) => m.winnerGroupId === null);
	invariant(currentMap, "No unreported map found");

	const mapReport = {
		mapId: currentMap.id,
		winnerGroupId: winnerId,
		reportedByUserId,
	};
	const winnerPreviousWins =
		winnerId === match.groupAlpha.id ? alphaWins : bravoWins;
	const matchIsOver = winnerPreviousWins + 1 >= mapsToWin;

	// Non-final map: report and continue
	if (!matchIsOver) {
		await updateMapWinner(mapReport);
		return { status: "MAP_REPORTED" };
	}

	// Set-ending map reported by staff: auto-finalize (no awaiting confirmation)
	if (isStaffReport) {
		const finalized = await finalizeMatch({
			match,
			winnerGroupId: winnerId,
			confirmedByUserId: reportedByUserId,
			preFinalize: async (trx) => {
				await updateMapWinner(mapReport, trx);
				await setGroupsAsInactive(match, trx);
			},
		});

		return { status: finalized ? "MATCH_FINALIZED" : "ALREADY_LOCKED" };
	}

	// Set-ending map: first report, await confirmation from other team
	const reporterGroupId = findGroupOf(match, reportedByUserId)?.id;
	invariant(reporterGroupId, "Reporter is not a member of any group");

	await db.transaction().execute(async (trx) => {
		await updateMapWinner(mapReport, trx);
		await SQGroupRepository.setAsInactive(reporterGroupId, trx);
	});

	return { status: "MATCH_REPORTED" };
}

async function handleMatchConfirmation({
	match,
	winnerId,
	reportedByUserId,
	confirmingReportedAt,
	isStaffReport,
}: {
	match: FoundMatch;
	winnerId: number;
	reportedByUserId: number;
	confirmingReportedAt?: number;
	isStaffReport?: boolean;
}): Promise<ReportMapWinnerResult> {
	const decidingMap = match.mapList.findLast((m) => m.winnerGroupId !== null);
	invariant(decidingMap, "No deciding map found");

	if (
		typeof confirmingReportedAt === "number" &&
		confirmingReportedAt !== decidingMap.reportedAt
	) {
		return { status: "STALE" };
	}

	const originalReporterGroupId = findGroupOf(
		match,
		decidingMap.reportedByUserId,
	)?.id;

	// Staff confirms on behalf of the non-reporting team; their group is the one
	// still ACTIVE and needs to be deactivated when the match finalizes.
	const groupToDeactivate = isStaffReport
		? originalReporterGroupId === match.groupAlpha.id
			? match.groupBravo.id
			: match.groupAlpha.id
		: findGroupOf(match, reportedByUserId)?.id;
	invariant(groupToDeactivate, "Reporter is not a member of any group");

	if (!isStaffReport) {
		// Same team re-reporting
		if (groupToDeactivate === originalReporterGroupId) {
			return { status: "STALE" };
		}

		if (winnerId !== decidingMap.winnerGroupId) {
			await SQGroupRepository.setAsInactive(groupToDeactivate);
			return { status: "SCORE_DISAGREEMENT" };
		}
	} else if (winnerId !== decidingMap.winnerGroupId) {
		return { status: "STALE" };
	}

	const finalized = await finalizeMatch({
		match,
		winnerGroupId: decisiveWinnerGroupId(match),
		confirmedByUserId: reportedByUserId,
		preFinalize: (trx) =>
			SQGroupRepository.setAsInactive(groupToDeactivate, trx),
	});

	return { status: finalized ? "MATCH_FINALIZED" : "ALREADY_LOCKED" };
}

async function finalizeMatch({
	match,
	winnerGroupId,
	confirmedByUserId,
	preFinalize,
}: {
	match: FoundMatch;
	winnerGroupId: number;
	confirmedByUserId: number | null;
	preFinalize: (trx: Transaction<DB>) => Promise<unknown>;
}) {
	// the match belongs to the season it was created in, not to whichever season
	// is open when it happens to be reported (up to 25h later, see Seasons)
	const season = Seasons.currentOrPrevious(
		databaseTimestampToDate(match.createdAt),
	)?.nth;
	invariant(typeof season === "number", `No season for match ${match.id}`);

	const [winner, loser] =
		match.groupAlpha.id === winnerGroupId
			? [match.groupAlpha, match.groupBravo]
			: [match.groupBravo, match.groupAlpha];
	const newSkills = await calculateMatchSkills({
		groupMatchId: match.id,
		season,
		winner: winner.members.map((m) => m.id),
		loser: loser.members.map((m) => m.id),
	});

	return db.transaction().execute(async (trx) => {
		const { isLocked, confirmedAt } = await findLockState(match.id, trx);
		if (isLocked || confirmedAt) return false;

		await preFinalize(trx);
		await ChatRepository.updateRoomsInactive([match.chatRoomId], true, trx);
		await trx
			.updateTable("GroupMatch")
			.set({
				confirmedAt: databaseTimestampNow(),
				confirmedByUserId,
			})
			.where("id", "=", match.id)
			.execute();
		// a pending cancel request's report is obsolete once the match finishes normally
		await deleteCancelRequest(match.id, trx);
		await MatchSkillRepository.insertMatchSkills(newSkills, trx);

		return true;
	});
}

/** Lock and cancel request state read inside the writing transaction so concurrent requests can't both pass the guards. */
function findLockState(matchId: number, trx: Transaction<DB>) {
	return trx
		.selectFrom("GroupMatch")
		.select((eb) => [
			"GroupMatch.confirmedAt",
			"GroupMatch.cancelRequestedByUserId",
			isLockedSubquery(eb, matchId).as("isLocked"),
		])
		.where("GroupMatch.id", "=", matchId)
		.executeTakeFirstOrThrow();
}

/** Matches of the last {@link UNFINISHED_MATCH_LOOKBACK_DAYS} days created before the given cutoff whose score was never confirmed and that no cancellation has locked. */
export function findUnfinishedMatchesCreatedBefore(cutoff: Date) {
	// the unary `+` keeps the planner off the `confirmedAt` index, which would walk the 100k+ matches
	// that have none: the canceled ones and all from before the column existed
	const notConfirmed = sql<SqlBool>`+${sql.ref("GroupMatch.confirmedAt")} is null`;

	return db
		.selectFrom("GroupMatch")
		.select(({ eb }) => [
			"GroupMatch.id",
			"GroupMatch.chatRoomId",
			jsonArrayFrom(
				eb
					.selectFrom("GroupMember")
					.select("GroupMember.userId")
					.where(isMemberOfMatch),
			).as("members"),
		])
		.where(notConfirmed)
		.where("GroupMatch.createdAt", "<", dateToDatabaseTimestamp(cutoff))
		.where(
			"GroupMatch.createdAt",
			">=",
			dateToDatabaseTimestamp(
				sub(new Date(), { days: UNFINISHED_MATCH_LOOKBACK_DAYS }),
			),
		)
		.where((eb) => eb.not(isLockedSubquery(eb, eb.ref("GroupMatch.id"))))
		.execute();
}

export type ResolveUnfinishedMatchResult =
	| { status: "CANCELED" }
	| { status: "CONFIRMED" }
	| { status: "ALREADY_LOCKED" };

/** Resolves a never-finished match: cancels when the score is not decisive, else confirms the one report on the other team's behalf. `confirmedByUserId` stays empty. */
export async function resolveUnfinishedMatch(
	matchId: number,
): Promise<ResolveUnfinishedMatchResult> {
	const match = await findById(matchId);
	invariant(match, "Match not found");

	if (match.isLocked || match.confirmedAt) {
		return { status: "ALREADY_LOCKED" };
	}

	if (!SendouQMatch.score(match).isDecisive) {
		await db.transaction().execute(async (trx) => {
			await trx
				.updateTable("GroupMatchMap")
				.set({ winnerGroupId: null })
				.where("matchId", "=", matchId)
				.execute();
			await setGroupsAsInactive(match, trx);
			await lockMatchWithoutSkillChange(match, trx);
			// a pending cancel request's report is one-sided, the other team never agreed to it
			await deleteCancelRequest(matchId, trx);
		});
		return { status: "CANCELED" };
	}

	const finalized = await finalizeMatch({
		match,
		winnerGroupId: decisiveWinnerGroupId(match),
		confirmedByUserId: null,
		preFinalize: (trx) => setGroupsAsInactive(match, trx),
	});

	return { status: finalized ? "CONFIRMED" : "ALREADY_LOCKED" };
}

export async function undoMatchReport({
	matchId,
	requestedByUserId,
	isStaff,
}: {
	matchId: number;
	requestedByUserId: number;
	isStaff?: boolean;
}): Promise<{ status: "SUCCESS" | "NOT_ALLOWED" | "ALREADY_LOCKED" }> {
	const match = await findById(matchId);
	invariant(match, "Match not found");

	if (match.isLocked) {
		return { status: "ALREADY_LOCKED" };
	}

	if (!SendouQMatch.score(match).isDecisive) {
		return { status: "NOT_ALLOWED" };
	}

	const decidingMapIndex = match.mapList.findLastIndex(
		(m) => m.winnerGroupId !== null,
	);
	const decidingMap = match.mapList[decidingMapIndex];
	invariant(decidingMap, "No deciding map found");

	if (!decidingMap.reportedByUserId) {
		return { status: "NOT_ALLOWED" };
	}

	const requesterGroup = findGroupOf(match, requestedByUserId);
	const reporterGroup = findGroupOf(match, decidingMap.reportedByUserId);

	if (!isStaff && requesterGroup !== reporterGroup) {
		return { status: "NOT_ALLOWED" };
	}

	await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("GroupMatchMap")
			.set({ winnerGroupId: null, reportedAt: null, reportedByUserId: null })
			.where("id", "=", decidingMap.id)
			.execute();
		await deletePlayedMapData({ match, mapIndex: decidingMapIndex }, trx);
	});

	return { status: "SUCCESS" };
}

export async function undoMapReport({
	matchId,
	mapIndex,
}: {
	matchId: number;
	mapIndex: number;
}): Promise<{ status: "SUCCESS" | "NOT_ALLOWED" | "ALREADY_LOCKED" }> {
	const match = await findById(matchId);
	invariant(match, "Match not found");

	if (match.isLocked) {
		return { status: "ALREADY_LOCKED" };
	}

	if (SendouQMatch.score(match).isDecisive) {
		return { status: "NOT_ALLOWED" };
	}

	const targetMap = match.mapList[mapIndex];
	if (!targetMap || targetMap.winnerGroupId === null) {
		return { status: "NOT_ALLOWED" };
	}

	const hasLaterReport = match.mapList
		.slice(mapIndex + 1)
		.some((m) => m.winnerGroupId !== null);
	if (hasLaterReport) {
		return { status: "NOT_ALLOWED" };
	}

	await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("GroupMatchMap")
			.set({ winnerGroupId: null })
			.where("id", "=", targetMap.id)
			.execute();
		await deletePlayedMapData({ match, mapIndex }, trx);
	});

	return { status: "SUCCESS" };
}

/**
 * Votes the one player both teams blamed for the cancellation out of their group's requeue
 * vote, so the rest can carry on without waiting for them. The teams naming nobody in common,
 * or more than one player between them, leaves the requeue to a plain vote. A group that was
 * put together by invites is left alone: it never votes and requeues with whoever it likes.
 */
async function recordAgreedNominationNoVote(
	{
		match,
		requesterGroupId,
		accepterNominatedUserIds,
	}: {
		match: FoundMatch;
		requesterGroupId: number;
		accepterNominatedUserIds: number[];
	},
	trx: Transaction<DB>,
) {
	const requesterNominations = await trx
		.selectFrom("GroupMatchCancelReportPlayer")
		.innerJoin(
			"GroupMatchCancelReport",
			"GroupMatchCancelReport.id",
			"GroupMatchCancelReportPlayer.cancelReportId",
		)
		.select("GroupMatchCancelReportPlayer.userId")
		.where("GroupMatchCancelReport.groupMatchId", "=", match.id)
		.where("GroupMatchCancelReport.groupId", "=", requesterGroupId)
		.execute();

	const agreedUserId = RejoinVote.agreedNominatedUserId([
		requesterNominations.map((nomination) => nomination.userId),
		accepterNominatedUserIds,
	]);
	const blamedGroup = findGroupOf(match, agreedUserId);

	if (agreedUserId === null || !blamedGroup?.matchmade) return;

	await GroupMatchContinueVoteRepository.upsertAll(
		{
			voters: [{ groupId: blamedGroup.id, userId: agreedUserId }],
			isContinuing: false,
		},
		trx,
	);
}

async function insertCancelReport(
	{
		nominatedUserIds,
		...args
	}: TablesInsertable["GroupMatchCancelReport"] & {
		nominatedUserIds: number[];
	},
	trx: Transaction<DB>,
) {
	const report = await trx
		.insertInto("GroupMatchCancelReport")
		.values(args)
		.returning("id")
		.executeTakeFirstOrThrow();

	await trx
		.insertInto("GroupMatchCancelReportPlayer")
		.values(
			nominatedUserIds.map((userId) => ({
				cancelReportId: report.id,
				userId,
			})),
		)
		.execute();
}

/** Clears the match's pending cancel request along with the report made with it. */
async function deleteCancelRequest(matchId: number, trx: Transaction<DB>) {
	await trx
		.updateTable("GroupMatch")
		.set({ cancelRequestedByUserId: null })
		.where("id", "=", matchId)
		.execute();
	await trx
		.deleteFrom("GroupMatchCancelReport")
		.where("groupMatchId", "=", matchId)
		.execute();
}

function updateMapWinner(
	{
		mapId,
		winnerGroupId,
		reportedByUserId,
	}: { mapId: number; winnerGroupId: number; reportedByUserId: number },
	trx?: Transaction<DB>,
) {
	return (trx ?? db)
		.updateTable("GroupMatchMap")
		.set({
			winnerGroupId,
			reportedAt: databaseTimestampNow(),
			reportedByUserId,
		})
		.where("id", "=", mapId)
		.execute();
}

/** Deletes what a map's report led to (weapons, scanned game links, continue votes), for when it is undone. */
async function deletePlayedMapData(
	{ match, mapIndex }: { match: FoundMatch; mapIndex: number },
	trx: Transaction<DB>,
) {
	await ReportedWeaponRepository.deleteByMapIndex(
		{ matchId: match.id, mapIndex },
		trx,
	);
	await ScannerIngestRepository.deleteLinksByGroupMatchMapId(
		match.mapList[mapIndex].id,
		trx,
	);
	await trx
		.deleteFrom("GroupMatchContinueVote")
		.where("GroupMatchContinueVote.groupId", "in", [
			match.groupAlpha.id,
			match.groupBravo.id,
		])
		.execute();
}

async function setGroupsAsInactive(match: FoundMatch, trx: Transaction<DB>) {
	await SQGroupRepository.setAsInactive(match.groupAlpha.id, trx);
	await SQGroupRepository.setAsInactive(match.groupBravo.id, trx);
}

/** Winner of a match whose score is decisive. */
function decisiveWinnerGroupId(match: FoundMatch) {
	const { alphaWins, mapsToWin } = SendouQMatch.score(match);

	return alphaWins >= mapsToWin ? match.groupAlpha.id : match.groupBravo.id;
}

/** The group the user plays the match in, `undefined` if in neither. */
function findGroupOf(match: FoundMatch, userId: number | null) {
	return [match.groupAlpha, match.groupBravo].find((group) =>
		group.members.some((member) => member.id === userId),
	);
}
