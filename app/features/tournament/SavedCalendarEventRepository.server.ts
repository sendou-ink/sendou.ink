import { precompileSelect } from "~/db/precompiled-select";
import { db } from "~/db/sql";
import { actorId } from "~/features/auth/core/user.server";
import type { ShowcaseCalendarEvent } from "~/features/calendar/calendar-types";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import { databaseTimestampNow } from "~/utils/dates";

export function saveOwn(tournamentId: number) {
	return db
		.insertInto("SavedCalendarEvent")
		.values({
			userId: actorId(),
			calendarEventId: calendarEventIdOfTournament(tournamentId),
		})
		.onConflict((oc) => oc.columns(["userId", "calendarEventId"]).doNothing())
		.execute();
}

export function unsaveByUserId({
	userId,
	tournamentId,
}: {
	userId: number;
	tournamentId: number;
}) {
	return db
		.deleteFrom("SavedCalendarEvent")
		.where("userId", "=", userId)
		.where("calendarEventId", "=", calendarEventIdOfTournament(tournamentId))
		.execute();
}

export async function isSaved({
	userId,
	tournamentId,
}: {
	userId: number;
	tournamentId: number;
}): Promise<boolean> {
	const row = await db
		.selectFrom("SavedCalendarEvent")
		.select("id")
		.where("userId", "=", userId)
		.where("calendarEventId", "=", calendarEventIdOfTournament(tournamentId))
		.executeTakeFirst();

	return Boolean(row);
}

/** Counts the saved tournaments of the user that haven't started yet. */
export async function countUpcomingByUserId(userId: number): Promise<number> {
	const result = await db
		.selectFrom("SavedCalendarEvent")
		.select((eb) => eb.fn.countAll<number>().as("count"))
		.where("SavedCalendarEvent.userId", "=", userId)
		.where("SavedCalendarEvent.calendarEventId", "in", (eb) =>
			eb
				.selectFrom("CalendarEventDate")
				.select("CalendarEventDate.eventId")
				.where("CalendarEventDate.startsAt", ">", databaseTimestampNow()),
		)
		.executeTakeFirstOrThrow();

	return result.count;
}

export async function findAllUpcomingByUserId(
	userId: number,
): Promise<ShowcaseCalendarEvent[]> {
	const saved = await savedTournamentIdsQuery.execute({ userId });
	const savedTournamentIds = saved.map((row) => row.tournamentId);

	const tournaments = await ShowcaseTournaments.upcomingTournaments();

	return tournaments.filter(
		(t) => !t.hidden && savedTournamentIds.includes(t.id),
	);
}

const savedTournamentIdsQuery = precompileSelect(
	({ userId }: { userId: number }) =>
		db
			.selectFrom("SavedCalendarEvent")
			.innerJoin(
				"CalendarEvent",
				"CalendarEvent.id",
				"SavedCalendarEvent.calendarEventId",
			)
			.select("CalendarEvent.tournamentId")
			.where("SavedCalendarEvent.userId", "=", userId),
);

export function deleteByTournamentId(tournamentId: number) {
	return db
		.deleteFrom("SavedCalendarEvent")
		.where("calendarEventId", "=", calendarEventIdOfTournament(tournamentId))
		.execute();
}

function calendarEventIdOfTournament(tournamentId: number) {
	return db
		.selectFrom("CalendarEvent")
		.select("CalendarEvent.id")
		.where("CalendarEvent.tournamentId", "=", tournamentId);
}
