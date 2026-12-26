import * as v from "valibot";
import { db } from "~/db/sql";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
	weekNumberToDateRange,
} from "~/utils/dates";
import { parseParams } from "~/utils/http-errors.server";
import { coerceNumber } from "~/utils/schema";
import { SENDOU_INK_BASE_URL } from "~/utils/urls";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetCalendarWeekResponse } from "../schema";

export const middleware = publicApiMiddleware;

const paramsSchema = v.object({
	year: v.pipe(coerceNumber(), v.integer(), v.minValue(2020), v.maxValue(2100)),
	week: v.pipe(coerceNumber(), v.integer(), v.minValue(1), v.maxValue(53)),
});

export const GET = async ({ params }: HandlerArgs) => {
	const { week, year } = parseParams({ params, schema: paramsSchema });

	const events = await fetchEventsOfWeek({
		week,
		year,
	});

	const result: GetCalendarWeekResponse = events.map((event) => ({
		name: event.name,
		startTime: databaseTimestampToDate(event.startsAt).toISOString(),
		tournamentId: event.tournamentId,
		tournamentUrl: event.tournamentId
			? `${SENDOU_INK_BASE_URL}${tournamentBracketsPage({ tournamentId: event.tournamentId })}`
			: null,
	}));

	return Response.json(result);
};

function fetchEventsOfWeek(args: { week: number; year: number }) {
	const { startTime, endTime } = weekNumberToDateRange(args);

	return db
		.selectFrom("CalendarEvent")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEvent.id",
			"CalendarEventDate.eventId",
		)
		.leftJoin("Tournament", "CalendarEvent.tournamentId", "Tournament.id")
		.select([
			"Tournament.id as tournamentId",
			"CalendarEvent.name",
			"CalendarEventDate.startsAt",
		])
		.where(
			"CalendarEventDate.startsAt",
			">=",
			dateToDatabaseTimestamp(startTime),
		)
		.where("CalendarEventDate.startsAt", "<", dateToDatabaseTimestamp(endTime))
		.where("CalendarEvent.hidden", "=", 0)
		.orderBy("CalendarEventDate.startsAt", "asc")
		.execute();
}
