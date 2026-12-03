import { addHours, startOfYear } from "date-fns";
import type {
	Expression,
	ExpressionBuilder,
	NotNull,
	Transaction,
} from "kysely";
import { sql } from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { DB, Tables } from "~/db/tables";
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
	concatUserSubmittedImagePrefix,
	dateInTimeZoneSql,
	groupMemberOfSeasonSql,
	jsonArrayFrom,
	jsonObjectFrom,
	matchProfileWeapons,
	skillCountsAsSeasonSet,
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
import {
	summarizeMaps,
	summarizePlayerResults,
} from "./core/summarizer.server";
import * as MatchSkillRepository from "./MatchSkillRepository.server";
import * as PlayerStatRepository from "./PlayerStatRepository.server";
import * as ReportedWeaponRepository from "./ReportedWeaponRepository.server";

const CHAT_ROOM_LIFESPAN_HOURS = 24;

/** Whether a GroupMatch with the given id exists. */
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

/** Matches owning the given chat rooms, with both groups' members' user ids. */
export async function findAllByChatRoomIds(chatRoomIds: number[]) {
	if (chatRoomIds.length === 0) return [];

	return db
		.selectFrom("GroupMatch")
		.select((eb) => [
			"GroupMatch.id",
			"GroupMatch.chatRoomId",
			jsonArrayFrom(
				eb
					.selectFrom("GroupMember")
					.select("GroupMember.userId")
					.where((inner) =>
						inner.or([
							inner(
								"GroupMember.groupId",
								"=",
								inner.ref("GroupMatch.alphaGroupId"),
							),
							inner(
								"GroupMember.groupId",
								"=",
								inner.ref("GroupMatch.bravoGroupId"),
							),
						]),
					),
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

export async function findById(id: number) {
	const result = await db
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
		}>()
		.executeTakeFirst();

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
const previousSkillColumn = (column: "ordinal" | "matchesCount") => {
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
};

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
	matchId: number,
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
						.leftJoin(
							"UserSubmittedImage",
							"AllTeam.avatarImgId",
							"UserSubmittedImage.id",
						)
						.select((teamEb) => [
							"AllTeam.id",
							"AllTeam.name",
							"AllTeam.customUrl",
							"AllTeam.mapModePreferences",
							concatUserSubmittedImagePrefix(
								teamEb.ref("UserSubmittedImage.url"),
							).as("avatarUrl"),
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
							"GroupMember.note",
							"GroupMember.tierName",
							"GroupMember.tierIsPlus",
							"User.inGameName",
							"User.vc",
							"User.languages",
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
export async function countSeasonResultPagesByUserId({
	userId,
	season,
	source = "ALL",
}: {
	userId: number;
	season: number;
	source?: SeasonResultSource;
}): Promise<number> {
	const row = await db
		.selectFrom("Skill")
		.select(({ fn }) => [fn.countAll().as("count")])
		.where((eb) => isSeasonResult(eb, { userId, season, source }))
		.executeTakeFirstOrThrow();

	return Math.ceil((row.count as number) / MATCHES_PER_SEASONS_PAGE);
}

/** The user's Skill rows of the season that are results of `source`. */
const isSeasonResult = (
	eb: ExpressionBuilder<DB, "Skill">,
	{
		userId,
		season,
		source,
	}: { userId: number; season: number; source: SeasonResultSource },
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
				),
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
const userSeasonSkills = ({
	userId,
	season,
}: {
	userId: number;
	season: number;
}) =>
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
}: {
	userId: number;
	season: number;
	page: number;
	source?: SeasonResultSource;
}) {
	const rows = await db
		.with("userSkill", () => userSeasonSkills({ userId, season }))
		.with("rosterSkill", (cte) =>
			cte
				.selectFrom("Skill")
				.innerJoin("SkillTeamUser", "SkillTeamUser.skillId", "Skill.id")
				.select((eb) => [
					"Skill.id",
					"Skill.tournamentId",
					"Skill.ordinal",
					"Skill.matchesCount",
					...previousRatingColumns(eb, "Skill.identifier"),
				])
				.where("SkillTeamUser.userId", "=", userId)
				.where("Skill.season", "=", season),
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
				.onRef("tournamentRosterSkill.tournamentId", "=", "Skill.tournamentId")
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
		.offset(MATCHES_PER_SEASONS_PAGE * (page - 1))
		.orderBy("Skill.id", "desc")
		.execute();

	return rows
		.map((row) => {
			if (row.groupMatch) {
				return {
					type: "GROUP_MATCH" as const,
					...R.omit(row, [
						"groupMatch",
						"tournamentResult",
						"spDiff",
						"teamSp",
						"teamSpDiff",
					]),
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
					...R.omit(row, [
						"groupMatch",
						"tournamentResult",
						"spDiff",
						"teamSp",
						"teamSpDiff",
					]),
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

/**
 * Summary of each of the given days (`yyyy-MM-dd` in `timeZone`, UTC by default, ascending) a user played season sets on, SendouQ matches,
 * ranked tournaments or both per `source`. The SP change is `null` when every change of the day was made while the
 * rating was still being calculated and so never shown.
 */
export async function findSeasonDaySummariesByUserId({
	userId,
	season,
	source = "ALL",
	dates,
	timeZone = "UTC",
}: {
	userId: number;
	season: number;
	source?: SeasonResultSource;
	dates: string[];
	timeZone?: string;
}) {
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
			join
				.on("GroupMember.userId", "=", userId)
				.on((onEb) =>
					onEb.or([
						onEb(
							"GroupMember.groupId",
							"=",
							onEb.ref("GroupMatch.alphaGroupId"),
						),
						onEb(
							"GroupMember.groupId",
							"=",
							onEb.ref("GroupMatch.bravoGroupId"),
						),
					]),
				),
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
}: {
	userId: number;
	season: number;
}) {
	const { starts, ends } = Seasons.nthToReportingDateRange(season);

	return db
		.selectFrom("GroupMember")
		.innerJoin("Group", "GroupMember.groupId", "Group.id")
		.innerJoin("GroupMatch", (join) =>
			join.on((eb) =>
				eb.or([
					eb("GroupMatch.alphaGroupId", "=", eb.ref("Group.id")),
					eb("GroupMatch.bravoGroupId", "=", eb.ref("Group.id")),
				]),
			),
		)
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

/** Returns both teams' cancel reports of a match with the nominated player ids, requester's report first. */
export async function findCancelReportsByGroupMatchId(groupMatchId: number) {
	return db
		.selectFrom("GroupMatchCancelReport")
		.select((eb) => [
			"GroupMatchCancelReport.groupId",
			"GroupMatchCancelReport.authorUserId",
			"GroupMatchCancelReport.reason",
			jsonArrayFrom(
				eb
					.selectFrom("GroupMatchCancelReportPlayer")
					.select("GroupMatchCancelReportPlayer.userId")
					.whereRef(
						"GroupMatchCancelReportPlayer.cancelReportId",
						"=",
						"GroupMatchCancelReport.id",
					),
			).as("nominatedPlayers"),
		])
		.where("GroupMatchCancelReport.groupMatchId", "=", groupMatchId)
		.orderBy("GroupMatchCancelReport.id", "asc")
		.execute();
}

/**
 * Counts per user how many canceled matches they have been nominated in as a cause,
 * both within the given season and within the current calendar year. Only finalized
 * cancellations count; a match where both teams nominated the user counts once.
 */
export async function findCancelNominationCountsByUserIds({
	userIds,
	season,
}: {
	userIds: number[];
	season: number;
}) {
	const seasonRange = Seasons.nthToReportingDateRange(season);
	const yearStarts = startOfYear(new Date());
	const from = new Date(
		Math.min(seasonRange.starts.getTime(), yearStarts.getTime()),
	);

	const rows = await db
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
		.select([
			"GroupMatchCancelReportPlayer.userId",
			"GroupMatch.id as groupMatchId",
			"GroupMatch.createdAt",
		])
		.where("GroupMatchCancelReportPlayer.userId", "in", userIds)
		.where("GroupMatch.createdAt", ">=", dateToDatabaseTimestamp(from))
		.execute();

	const rowsByUserId = R.groupBy(rows, (row) => row.userId);

	return userIds.map((userId) => {
		const userMatches = R.uniqueBy(
			rowsByUserId[userId] ?? [],
			(row) => row.groupMatchId,
		);

		return {
			userId,
			seasonCount: userMatches.filter(
				(row) =>
					row.createdAt >= dateToDatabaseTimestamp(seasonRange.starts) &&
					row.createdAt <= dateToDatabaseTimestamp(seasonRange.ends),
			).length,
			yearCount: userMatches.filter(
				(row) => row.createdAt >= dateToDatabaseTimestamp(yearStarts),
			).length,
		};
	});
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
 * left out), last finalized first, with both teams' cancel reports, requester's first.
 */
export function findRecentFinalizedCancels(limit: number) {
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
				.groupBy("GroupMatchCancelReport.groupMatchId")
				.orderBy("latestReportId", "desc")
				.limit(limit),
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

		await SQGroupRepository.syncTeamId(alphaGroupId, trx);
		await SQGroupRepository.syncTeamId(bravoGroupId, trx);

		// both groups are locked into this match, so anything pending is moot
		await SQGroupRepository.deleteLikesAndSuggestionsByGroupId(
			alphaGroupId,
			trx,
		);
		await SQGroupRepository.deleteLikesAndSuggestionsByGroupId(
			bravoGroupId,
			trx,
		);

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

/** Tiers of a starting match's two groups and of the members they are made of. */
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
		await SQGroupRepository.setAsInactive(match.groupAlpha.id, trx);
		await SQGroupRepository.setAsInactive(match.groupBravo.id, trx);
		await lockMatchWithoutSkillChange(match, trx);
		await trx
			.updateTable("GroupMatch")
			.set({ cancelRequestedByUserId: null })
			.where("id", "=", matchId)
			.execute();
		// a pending cancel request's report is one-sided, staff canceling overrides it
		await trx
			.deleteFrom("GroupMatchCancelReport")
			.where("groupMatchId", "=", matchId)
			.execute();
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

	const requesterGroupId = buildMembers(match).find(
		(m) => m.id === requestedByUserId,
	)?.groupId;
	invariant(requesterGroupId, "Requester is not a member of any group");

	return db.transaction().execute<RequestCancelResult>(async (trx) => {
		const cancelState = await findCancelState(matchId, trx);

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

	const members = buildMembers(match);

	const accepterGroupId = members.find(
		(m) => m.id === acceptedByUserId,
	)?.groupId;
	invariant(accepterGroupId, "Accepter is not a member of any group");

	return db.transaction().execute<AcceptCancelResult>(async (trx) => {
		const cancelState = await findCancelState(matchId, trx);

		if (cancelState.isLocked) {
			return { status: "ALREADY_LOCKED" };
		}

		if (!cancelState.cancelRequestedByUserId) {
			return { status: "NO_CANCEL_REQUEST" };
		}

		const requesterGroupId = members.find(
			(m) => m.id === cancelState.cancelRequestedByUserId,
		)?.groupId;
		invariant(requesterGroupId, "Requester is not a member of any group");

		if (accepterGroupId === requesterGroupId) {
			return { status: "NOT_ALLOWED" };
		}

		await SQGroupRepository.setAsInactive(requesterGroupId, trx);
		await SQGroupRepository.setAsInactive(accepterGroupId, trx);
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

	const members = buildMembers(match);
	const requesterGroupId = members.find(
		(m) => m.id === match.cancelRequestedByUserId,
	)?.groupId;
	const refuserGroupId = members.find((m) => m.id === refusedByUserId)?.groupId;
	invariant(refuserGroupId, "Refuser is not a member of any group");

	if (refuserGroupId === requesterGroupId) {
		return { status: "NOT_ALLOWED" };
	}

	await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("GroupMatch")
			.set({ cancelRequestedByUserId: null })
			.where("id", "=", matchId)
			.execute();
		await trx
			.deleteFrom("GroupMatchCancelReport")
			.where("groupMatchId", "=", matchId)
			.execute();
	});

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
	matchId,
	winnerId,
	reportedByUserId,
	reportedCount,
	confirmingReportedAt,
	isStaffReport,
}: {
	matchId: number;
	winnerId: number;
	reportedByUserId: number;
	reportedCount: number;
	confirmingReportedAt?: number;
	isStaffReport?: boolean;
}): Promise<ReportMapWinnerResult> {
	const match = await findById(matchId);
	invariant(match, "Match not found");

	if (match.isLocked) {
		return { status: "ALREADY_LOCKED" };
	}

	if (winnerId !== match.groupAlpha.id && winnerId !== match.groupBravo.id) {
		return { status: "INVALID_WINNER" };
	}

	const {
		mapsToWin,
		alphaWins: existingAlphaWins,
		bravoWins: existingBravoWins,
		isDecisive: scoreAlreadyDecisive,
	} = SendouQMatch.score(match);

	const actualReportedCount = match.mapList.filter(
		(m) => m.winnerGroupId !== null,
	).length;

	if (scoreAlreadyDecisive) {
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
			existingAlphaWins,
			mapsToWin,
			confirmingReportedAt,
			isStaffReport,
		});
	}

	if (actualReportedCount !== reportedCount) {
		return { status: "STALE" };
	}

	const currentMap = match.mapList.find((m) => m.winnerGroupId === null);
	invariant(currentMap, "No unreported map found");

	const alphaWins =
		existingAlphaWins + (winnerId === match.groupAlpha.id ? 1 : 0);
	const bravoWins =
		existingBravoWins + (winnerId === match.groupBravo.id ? 1 : 0);
	const matchIsOver = alphaWins >= mapsToWin || bravoWins >= mapsToWin;

	// Non-final map: report and continue
	if (!matchIsOver) {
		await db
			.updateTable("GroupMatchMap")
			.set({
				winnerGroupId: winnerId,
				reportedAt: databaseTimestampNow(),
				reportedByUserId,
			})
			.where("id", "=", currentMap.id)
			.execute();
		return { status: "MAP_REPORTED" };
	}

	// Set-ending map reported by staff: auto-finalize (no awaiting confirmation)
	if (isStaffReport) {
		return handleStaffFinalization({
			match,
			currentMap,
			winnerId,
			reportedByUserId,
		});
	}

	// Set-ending map: first report, await confirmation from other team
	const members = buildMembers(match);
	const reporterGroupId = members.find(
		(m) => m.id === reportedByUserId,
	)?.groupId;
	invariant(reporterGroupId, "Reporter is not a member of any group");

	await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("GroupMatchMap")
			.set({
				winnerGroupId: winnerId,
				reportedAt: databaseTimestampNow(),
				reportedByUserId,
			})
			.where("id", "=", currentMap.id)
			.execute();
		await SQGroupRepository.setAsInactive(reporterGroupId, trx);
	});

	return { status: "MATCH_REPORTED" };
}

async function handleMatchConfirmation({
	match,
	winnerId,
	reportedByUserId,
	existingAlphaWins,
	mapsToWin,
	confirmingReportedAt,
	isStaffReport,
}: {
	match: NonNullable<Awaited<ReturnType<typeof findById>>>;
	winnerId: number;
	reportedByUserId: number;
	existingAlphaWins: number;
	mapsToWin: number;
	confirmingReportedAt?: number;
	isStaffReport?: boolean;
}): Promise<ReportMapWinnerResult> {
	const members = buildMembers(match);

	// Find the deciding map (last map with a winner)
	const decidingMap = match.mapList
		.toReversed()
		.find((m) => m.winnerGroupId !== null);
	invariant(decidingMap, "No deciding map found");

	if (
		typeof confirmingReportedAt === "number" &&
		confirmingReportedAt !== decidingMap.reportedAt
	) {
		return { status: "STALE" };
	}

	const originalReporterGroupId = decidingMap.reportedByUserId
		? members.find((m) => m.id === decidingMap.reportedByUserId)?.groupId
		: undefined;

	// Staff confirms on behalf of the non-reporting team; their group is the one
	// still ACTIVE and needs to be deactivated when the match finalizes.
	const groupToDeactivate = isStaffReport
		? originalReporterGroupId === match.groupAlpha.id
			? match.groupBravo.id
			: match.groupAlpha.id
		: members.find((m) => m.id === reportedByUserId)?.groupId;
	invariant(groupToDeactivate, "Reporter is not a member of any group");

	if (!isStaffReport) {
		// Same team re-reporting
		if (groupToDeactivate === originalReporterGroupId) {
			return { status: "STALE" };
		}

		// Other team reports a different winner for the deciding map
		if (winnerId !== decidingMap.winnerGroupId) {
			await SQGroupRepository.setAsInactive(groupToDeactivate);
			return { status: "SCORE_DISAGREEMENT" };
		}
	} else if (winnerId !== decidingMap.winnerGroupId) {
		return { status: "STALE" };
	}

	// Other team confirms the score — finalize
	const winnerGroupId =
		existingAlphaWins >= mapsToWin ? match.groupAlpha.id : match.groupBravo.id;
	const loserGroupId =
		existingAlphaWins >= mapsToWin ? match.groupBravo.id : match.groupAlpha.id;

	const winners: ("ALPHA" | "BRAVO")[] = match.mapList
		.filter((m) => m.winnerGroupId !== null)
		.map((m) => (m.winnerGroupId === match.groupAlpha.id ? "ALPHA" : "BRAVO"));

	const finalized = await finalizeMatch({
		match,
		members,
		winners,
		winnerGroupId,
		loserGroupId,
		confirmedByUserId: reportedByUserId,
		preFinalize: (trx) =>
			SQGroupRepository.setAsInactive(groupToDeactivate, trx),
	});

	if (!finalized) {
		return { status: "ALREADY_LOCKED" };
	}

	return { status: "MATCH_FINALIZED" };
}

async function handleStaffFinalization({
	match,
	currentMap,
	winnerId,
	reportedByUserId,
}: {
	match: NonNullable<Awaited<ReturnType<typeof findById>>>;
	currentMap: NonNullable<
		Awaited<ReturnType<typeof findById>>
	>["mapList"][number];
	winnerId: number;
	reportedByUserId: number;
}): Promise<ReportMapWinnerResult> {
	const winnerGroupId = winnerId;
	const loserGroupId =
		winnerId === match.groupAlpha.id
			? match.groupBravo.id
			: match.groupAlpha.id;

	const members = buildMembers(match);

	const winners: ("ALPHA" | "BRAVO")[] = [
		...match.mapList
			.filter((m) => m.winnerGroupId !== null)
			.map((m) =>
				m.winnerGroupId === match.groupAlpha.id
					? ("ALPHA" as const)
					: ("BRAVO" as const),
			),
		winnerId === match.groupAlpha.id ? "ALPHA" : "BRAVO",
	];

	const finalized = await finalizeMatch({
		match,
		members,
		winners,
		winnerGroupId,
		loserGroupId,
		confirmedByUserId: reportedByUserId,
		preFinalize: async (trx) => {
			await trx
				.updateTable("GroupMatchMap")
				.set({
					winnerGroupId,
					reportedAt: databaseTimestampNow(),
					reportedByUserId,
				})
				.where("id", "=", currentMap.id)
				.execute();
			await SQGroupRepository.setAsInactive(match.groupAlpha.id, trx);
			await SQGroupRepository.setAsInactive(match.groupBravo.id, trx);
		},
	});

	if (!finalized) {
		return { status: "ALREADY_LOCKED" };
	}

	return { status: "MATCH_FINALIZED" };
}

async function finalizeMatch({
	match,
	members,
	winners,
	winnerGroupId,
	loserGroupId,
	confirmedByUserId,
	preFinalize,
}: {
	match: NonNullable<Awaited<ReturnType<typeof findById>>>;
	members: ReturnType<typeof buildMembers>;
	winners: ("ALPHA" | "BRAVO")[];
	winnerGroupId: number;
	loserGroupId: number;
	confirmedByUserId: number | null;
	preFinalize?: (trx: Transaction<DB>) => Promise<unknown>;
}) {
	// the match belongs to the season it was created in, not to whichever season
	// is open when it happens to be reported (up to 25h later, see Seasons)
	const season = Seasons.currentOrPrevious(
		databaseTimestampToDate(match.createdAt),
	)?.nth;
	invariant(typeof season === "number", `No season for match ${match.id}`);

	const newSkills = await calculateMatchSkills({
		groupMatchId: match.id,
		season,
		winner: (match.groupAlpha.id === winnerGroupId
			? match.groupAlpha
			: match.groupBravo
		).members.map((m) => m.id),
		loser: (match.groupAlpha.id === loserGroupId
			? match.groupAlpha
			: match.groupBravo
		).members.map((m) => m.id),
	});

	return db.transaction().execute(async (trx) => {
		const { isLocked, confirmedAt } = await findLockState(match.id, trx);
		if (isLocked || confirmedAt) return false;

		if (preFinalize) await preFinalize(trx);
		await ChatRepository.updateRoomsInactive([match.chatRoomId], true, trx);
		await trx
			.updateTable("GroupMatch")
			.set({
				confirmedAt: databaseTimestampNow(),
				confirmedByUserId,
				cancelRequestedByUserId: null,
			})
			.where("id", "=", match.id)
			.execute();
		// a pending cancel request's report is obsolete once the match finishes normally
		await trx
			.deleteFrom("GroupMatchCancelReport")
			.where("groupMatchId", "=", match.id)
			.execute();
		await PlayerStatRepository.upsertMapResults(
			summarizeMaps({ match, season, members, winners }),
			trx,
		);
		await PlayerStatRepository.upsertPlayerResults(
			summarizePlayerResults({ match, season, members, winners }),
			trx,
		);
		await MatchSkillRepository.insertMatchSkills(newSkills, trx);

		return true;
	});
}

/** Lock state read inside the finalizing transaction so concurrent confirmations can't both finalize. */
function findLockState(matchId: number, trx: Transaction<DB>) {
	return trx
		.selectFrom("GroupMatch")
		.select((eb) => [
			"GroupMatch.confirmedAt",
			isLockedSubquery(eb, matchId).as("isLocked"),
		])
		.where("GroupMatch.id", "=", matchId)
		.executeTakeFirstOrThrow();
}

/** Matches created before the given cutoff whose score was never confirmed and that no cancellation has locked. */
export function findUnfinishedMatchesCreatedBefore(cutoff: Date) {
	return db
		.selectFrom("GroupMatch")
		.select(({ eb }) => [
			"GroupMatch.id",
			"GroupMatch.chatRoomId",
			jsonArrayFrom(
				eb
					.selectFrom("GroupMember")
					.select("GroupMember.userId")
					.where((wb) =>
						wb.or([
							wb("GroupMember.groupId", "=", wb.ref("GroupMatch.alphaGroupId")),
							wb("GroupMember.groupId", "=", wb.ref("GroupMatch.bravoGroupId")),
						]),
					),
			).as("members"),
		])
		.where("GroupMatch.confirmedAt", "is", null)
		.where("GroupMatch.createdAt", "<", dateToDatabaseTimestamp(cutoff))
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom("Skill")
						.select("Skill.id")
						.whereRef("Skill.groupMatchId", "=", "GroupMatch.id"),
				),
			),
		)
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

	const { mapsToWin, alphaWins, isDecisive } = SendouQMatch.score(match);

	if (!isDecisive) {
		await db.transaction().execute(async (trx) => {
			await trx
				.updateTable("GroupMatchMap")
				.set({ winnerGroupId: null })
				.where("matchId", "=", matchId)
				.execute();
			await SQGroupRepository.setAsInactive(match.groupAlpha.id, trx);
			await SQGroupRepository.setAsInactive(match.groupBravo.id, trx);
			await lockMatchWithoutSkillChange(match, trx);
			await trx
				.updateTable("GroupMatch")
				.set({ cancelRequestedByUserId: null })
				.where("id", "=", matchId)
				.execute();
		});
		return { status: "CANCELED" };
	}

	const winnerGroupId =
		alphaWins >= mapsToWin ? match.groupAlpha.id : match.groupBravo.id;
	const loserGroupId =
		alphaWins >= mapsToWin ? match.groupBravo.id : match.groupAlpha.id;

	const winners: ("ALPHA" | "BRAVO")[] = match.mapList
		.filter((m) => m.winnerGroupId !== null)
		.map((m) => (m.winnerGroupId === match.groupAlpha.id ? "ALPHA" : "BRAVO"));

	const finalized = await finalizeMatch({
		match,
		members: buildMembers(match),
		winners,
		winnerGroupId,
		loserGroupId,
		confirmedByUserId: null,
		preFinalize: async (trx) => {
			await SQGroupRepository.setAsInactive(match.groupAlpha.id, trx);
			await SQGroupRepository.setAsInactive(match.groupBravo.id, trx);
		},
	});

	if (!finalized) {
		return { status: "ALREADY_LOCKED" };
	}

	return { status: "CONFIRMED" };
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
	const decidingMap =
		decidingMapIndex === -1 ? undefined : match.mapList[decidingMapIndex];
	invariant(decidingMap, "No deciding map found");

	if (!decidingMap.reportedByUserId) {
		return { status: "NOT_ALLOWED" };
	}

	const members = buildMembers(match);
	const requesterGroupId = members.find(
		(m) => m.id === requestedByUserId,
	)?.groupId;
	const reporterGroupId = members.find(
		(m) => m.id === decidingMap.reportedByUserId,
	)?.groupId;

	if (!isStaff && requesterGroupId !== reporterGroupId) {
		return { status: "NOT_ALLOWED" };
	}

	await db.transaction().execute(async (trx) => {
		await trx
			.updateTable("GroupMatchMap")
			.set({ winnerGroupId: null, reportedAt: null, reportedByUserId: null })
			.where("id", "=", decidingMap.id)
			.execute();

		await ReportedWeaponRepository.deleteByMapIndex(
			{ matchId, mapIndex: decidingMapIndex },
			trx,
		);
		await ScannerIngestRepository.deleteLinksByGroupMatchMapId(
			decidingMap.id,
			trx,
		);

		await trx
			.deleteFrom("GroupMatchContinueVote")
			.where("GroupMatchContinueVote.groupId", "in", [
				match.groupAlpha.id,
				match.groupBravo.id,
			])
			.execute();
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

		await ReportedWeaponRepository.deleteByMapIndex({ matchId, mapIndex }, trx);
		await ScannerIngestRepository.deleteLinksByGroupMatchMapId(
			targetMap.id,
			trx,
		);

		await trx
			.deleteFrom("GroupMatchContinueVote")
			.where("GroupMatchContinueVote.groupId", "in", [
				match.groupAlpha.id,
				match.groupBravo.id,
			])
			.execute();
	});

	return { status: "SUCCESS" };
}

/** Cancel request state read inside the writing transaction so concurrent requests can't both pass the guards. */
function findCancelState(matchId: number, trx: Transaction<DB>) {
	return trx
		.selectFrom("GroupMatch")
		.select((eb) => [
			"GroupMatch.cancelRequestedByUserId",
			isLockedSubquery(eb, matchId).as("isLocked"),
		])
		.where("GroupMatch.id", "=", matchId)
		.executeTakeFirstOrThrow();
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
		match: NonNullable<Awaited<ReturnType<typeof findById>>>;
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
	const blamedGroup = [match.groupAlpha, match.groupBravo].find((group) =>
		group.members.some((member) => member.id === agreedUserId),
	);

	if (agreedUserId === null || !blamedGroup?.matchmade) return;

	await trx
		.insertInto("GroupMatchContinueVote")
		.values({
			groupId: blamedGroup.id,
			userId: agreedUserId,
			isContinuing: 0,
		})
		.onConflict((oc) =>
			oc.columns(["groupId", "userId"]).doUpdateSet({ isContinuing: 0 }),
		)
		.execute();
}

async function insertCancelReport(
	{
		groupMatchId,
		groupId,
		authorUserId,
		reason,
		nominatedUserIds,
	}: {
		groupMatchId: number;
		groupId: number;
		authorUserId: number;
		reason: string;
		nominatedUserIds: number[];
	},
	trx: Transaction<DB>,
) {
	const report = await trx
		.insertInto("GroupMatchCancelReport")
		.values({ groupMatchId, groupId, authorUserId, reason })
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

function buildMembers(
	match: NonNullable<Awaited<ReturnType<typeof findById>>>,
) {
	return [
		...match.groupAlpha.members.map((m) => ({
			...m,
			groupId: match.groupAlpha.id,
		})),
		...match.groupBravo.members.map((m) => ({
			...m,
			groupId: match.groupBravo.id,
		})),
	];
}
