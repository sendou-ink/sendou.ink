import { CALENDAR_PAGE, SENDOU_INK_BASE_URL } from "~/utils/urls";
import {
	calendarNewSearchParams,
	calendarSearchParams,
	dayViewedParams,
	eventsFeedSearchParams,
} from "./calendar-search-params";
import type { CalendarFilters } from "./calendar-types";

export const calendarPage = (args?: { dayViewed?: Temporal.PlainDate }) =>
	calendarSearchParams.href(
		CALENDAR_PAGE,
		args?.dayViewed ? dayViewedParams(args.dayViewed) : {},
	);

export const calendarIcalFeed = (filters?: CalendarFilters) =>
	calendarSearchParams.href(`${SENDOU_INK_BASE_URL}/calendar.ics`, {
		...(filters ?? {}),
	});

export const eventsIcalFeed = (token: string) =>
	eventsFeedSearchParams.href(`${SENDOU_INK_BASE_URL}/events.ics`, { token });

export const calendarEditPage = (eventId?: number) =>
	calendarNewSearchParams.href("/calendar/new", {
		eventId: eventId ?? null,
	});

export const tournamentEditPage = (eventId: number) =>
	calendarNewSearchParams.href("/calendar/new", {
		eventId,
		tournament: true,
	});
