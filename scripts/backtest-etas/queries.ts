import { sql } from "kysely";
import { db } from "~/db/sql";
import { dateToDatabaseTimestamp } from "~/utils/dates";

/** Finalized online tournaments (no venue, no league, no test) starting since the date, oldest first. */
export async function onlineTournamentIds(since: Date) {
	const rows = await db
		.selectFrom("Tournament")
		.innerJoin("CalendarEvent", "CalendarEvent.tournamentId", "Tournament.id")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.leftJoin(
			"CalendarEventVenue",
			"CalendarEventVenue.eventId",
			"CalendarEvent.id",
		)
		.select("Tournament.id")
		.where("Tournament.isFinalized", "=", 1)
		.where("CalendarEventVenue.eventId", "is", null)
		.where("CalendarEventDate.startsAt", ">=", dateToDatabaseTimestamp(since))
		.where(
			sql<number>`json_extract("Tournament"."settings", '$.isTest')`,
			"is not",
			1,
		)
		.where(
			sql<number>`json_extract("Tournament"."settings", '$.isLeague')`,
			"is not",
			1,
		)
		.groupBy("Tournament.id")
		.orderBy("Tournament.id", "asc")
		.execute();

	return rows.map((row) => row.id);
}
