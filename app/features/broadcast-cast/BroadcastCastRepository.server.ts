import {
	type Expression,
	type ExpressionBuilder,
	type NotNull,
	type SqlBool,
	sql,
} from "kysely";
import { db } from "~/db/sql";
import type { DB } from "~/db/tables";
import type { EventNameFilter } from "~/features/tournament-organization/core/Series";
import { databaseTimestampToDate } from "~/utils/dates";
import {
	calendarEventNameMatchesSeries,
	isStartingDivisionTier,
	RESULT_TIER,
	tournamentLogoOrNull,
	userAvatar,
} from "~/utils/kysely.server";
import type * as TeamShowcase from "./core/TeamShowcase";

/** Casters by their user ids, in no particular order. */
export function findAllCastersByUserIds(userIds: number[]) {
	if (userIds.length === 0) return Promise.resolve([]);

	return db
		.selectFrom("User")
		.select((eb) => [
			"User.id as userId",
			"User.username as name",
			"User.pronouns",
			"User.customUrl",
			userAvatar(eb).as("avatar"),
		])
		.where("User.id", "in", userIds)
		.execute();
}

/** Reported games of the matches, each match's in playing order. */
export function findAllGameResultsByMatchIds(matchIds: number[]) {
	if (matchIds.length === 0) return Promise.resolve([]);

	return db
		.selectFrom("TournamentMatchGameResult")
		.select([
			"TournamentMatchGameResult.matchId",
			"TournamentMatchGameResult.mode",
			"TournamentMatchGameResult.stageId",
			"TournamentMatchGameResult.winnerTeamId",
			"TournamentMatchGameResult.createdAt",
		])
		.where("TournamentMatchGameResult.matchId", "in", matchIds)
		.orderBy("TournamentMatchGameResult.matchId", "asc")
		.orderBy("TournamentMatchGameResult.number", "asc")
		.execute();
}

/** When each of the matches had its last game reported, matches with no games left out. */
export function findAllLastGameReportedAtByMatchIds(matchIds: number[]) {
	if (matchIds.length === 0) return Promise.resolve([]);

	return db
		.selectFrom("TournamentMatchGameResult")
		.select(({ fn }) => [
			"TournamentMatchGameResult.matchId",
			fn.max("TournamentMatchGameResult.createdAt").as("lastReportedAt"),
		])
		.where("TournamentMatchGameResult.matchId", "in", matchIds)
		.groupBy("TournamentMatchGameResult.matchId")
		.execute();
}

/** Maps the team picked for the tournament's map lists. */
export function findMapPoolByTournamentTeamId(tournamentTeamId: number) {
	return db
		.selectFrom("MapPoolMap")
		.select(["MapPoolMap.mode", "MapPoolMap.stageId"])
		.where("MapPoolMap.tournamentTeamId", "=", tournamentTeamId)
		.execute();
}

/**
 * The users' results in the organization's other events of the series (by name, see `calendarEventNameMatchesSeries`),
 * hosted and reported ones alike.
 */
export function findAllSeriesResultsByUserIds({
	userIds,
	organizationId,
	eventNameFilter,
	excludeTournamentId,
}: {
	userIds: number[];
	organizationId: number;
	eventNameFilter: EventNameFilter;
	excludeTournamentId: number;
}) {
	const isEventOfTheSeries = (eb: ExpressionBuilder<DB, "CalendarEvent">) =>
		eb.and([
			eb("CalendarEvent.organizationId", "=", organizationId),
			eb("CalendarEvent.hidden", "=", 0),
			calendarEventNameMatchesSeries(eventNameFilter)(eb),
		]);

	return memberResults({
		userIds,
		excludeTournamentId,
		hosted: (eb) => isEventOfTheSeries(eb),
		reported: (eb) => isEventOfTheSeries(eb),
	});
}

/** The results the users highlighted on their profile, hosted and reported ones alike. */
export function findAllHighlightedResultsByUserIds({
	userIds,
	excludeTournamentId,
}: {
	userIds: number[];
	excludeTournamentId: number;
}) {
	return memberResults({
		userIds,
		excludeTournamentId,
		hosted: (eb) => eb("TournamentResult.isHighlight", "=", 1),
		reported: (eb) =>
			eb.exists(
				eb
					.selectFrom("UserResultHighlight")
					.select("UserResultHighlight.userId")
					.whereRef(
						"UserResultHighlight.userId",
						"=",
						"CalendarEventResultPlayer.userId",
					)
					.whereRef(
						"UserResultHighlight.teamId",
						"=",
						"CalendarEventResultTeam.id",
					),
			),
	});
}

async function memberResults({
	userIds,
	excludeTournamentId,
	hosted,
	reported,
}: {
	userIds: number[];
	excludeTournamentId: number;
	hosted: (
		eb: ExpressionBuilder<DB, "TournamentResult" | "CalendarEvent">,
	) => Expression<SqlBool>;
	reported: (
		eb: ExpressionBuilder<
			DB,
			"CalendarEventResultPlayer" | "CalendarEventResultTeam" | "CalendarEvent"
		>,
	) => Expression<SqlBool>;
}): Promise<TeamShowcase.MemberResult[]> {
	if (userIds.length === 0) return [];

	const hostedRows = await db
		.selectFrom("TournamentResult")
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentResult.tournamentId",
		)
		.innerJoin("Tournament", "Tournament.id", "TournamentResult.tournamentId")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentResult.tournamentTeamId",
		)
		// a tournament with many divisions is tiered per starting bracket
		.leftJoin("TournamentDivisionTier", (join) =>
			join
				.onRef(
					"TournamentDivisionTier.tournamentId",
					"=",
					"TournamentResult.tournamentId",
				)
				.on(isStartingDivisionTier("TournamentTeam.startingBracketIdx")),
		)
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.select((eb) => [
			"TournamentResult.userId",
			"TournamentResult.tournamentTeamId as teamId",
			"CalendarEvent.name as eventName",
			tournamentLogoOrNull(eb).as("logoUrl"),
			eb.fn.min("CalendarEventDate.startsAt").as("startsAt"),
			"TournamentResult.placement",
			"TournamentResult.participantCount",
			RESULT_TIER.as("tier"),
		])
		.where("TournamentResult.userId", "in", userIds)
		.where("TournamentResult.tournamentId", "!=", excludeTournamentId)
		.where((eb) => hosted(eb))
		.groupBy(["TournamentResult.userId", "TournamentResult.tournamentId"])
		.execute();
	const reportedRows = await db
		.selectFrom("CalendarEventResultPlayer")
		.innerJoin(
			"CalendarEventResultTeam",
			"CalendarEventResultTeam.id",
			"CalendarEventResultPlayer.teamId",
		)
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.id",
			"CalendarEventResultTeam.eventId",
		)
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.select((eb) => [
			"CalendarEventResultPlayer.userId",
			"CalendarEventResultTeam.id as teamId",
			"CalendarEvent.name as eventName",
			tournamentLogoOrNull(eb).as("logoUrl"),
			eb.fn.min("CalendarEventDate.startsAt").as("startsAt"),
			"CalendarEventResultTeam.placement",
			"CalendarEvent.participantCount",
			sql<number | null>`null`.as("tier"),
		])
		.$narrowType<{ userId: NotNull }>()
		.where("CalendarEventResultPlayer.userId", "in", userIds)
		// a tournament of the site reports its own results, read above. The unary `+` keeps the
		// planner off the tournament id index, which would walk every reported event of the site
		.where(sql`+${sql.ref("CalendarEvent.tournamentId")}`, "is", null)
		.where((eb) => reported(eb))
		.groupBy(["CalendarEventResultPlayer.userId", "CalendarEventResultTeam.id"])
		.execute();

	return [
		...hostedRows.map((row) => ({ ...row, teamKey: `hosted-${row.teamId}` })),
		...reportedRows.map((row) => ({
			...row,
			teamKey: `reported-${row.teamId}`,
		})),
	].map(({ teamId: _teamId, startsAt, ...row }) => ({
		...row,
		startTime: databaseTimestampToDate(startsAt).getTime(),
	}));
}
