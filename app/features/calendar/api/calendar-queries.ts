import { query } from "@solidjs/router";
import { add, startOfWeek, sub } from "date-fns";
import * as R from "remeda";
import * as v from "valibot";
import type { UserPreferences } from "~/db/tables-json";
import { getUser } from "~/features/auth/core/user.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { notFound } from "~/utils/remix.server";
import type { NoArgsQueryData } from "~/utils/types";
import * as CalendarRepository from "../CalendarRepository.server";
import { DAYS_SHOWN_AT_A_TIME } from "../calendar-constants";
import { calendarFiltersSearchParamsSchema } from "../calendar-schemas";
import {
	type calendarSearchParams,
	calendarSearchParamsSchema,
} from "../calendar-search-params";
import * as CalendarEvent from "../core/CalendarEvent";
import * as LanVenue from "../core/LanVenue";

export type CalendarWeekData = Awaited<ReturnType<typeof calendarWeek>>;

export type LanMapData = NoArgsQueryData<typeof lanMap>;

/**
 * The events of `/calendar` around the week viewed (the current one when no day is given) matching its filters: the
 * viewer's saved defaults until they edit the filters, then the ones of the URL.
 */
export const calendarWeek = query(
	async (
		searchParams: SearchParamsValues<typeof calendarSearchParams.shape>,
	) => {
		"use server";

		const parsedSearchParams = v.safeParse(
			calendarSearchParamsSchema,
			searchParams,
		);
		if (!parsedSearchParams.success) notFound();
		const { day, month, year } = parsedSearchParams.output;

		const user = getUser();

		const dateViewed =
			typeof day === "number" &&
			typeof month === "number" &&
			typeof year === "number"
				? { day, month, year }
				: undefined;

		const date = dateViewed
			? new Date(
					Date.UTC(dateViewed.year, dateViewed.month, dateViewed.day),
				).getTime()
			: Date.now();

		const weekStart = startOfWeek(new Date(date), { weekStartsOn: 1 });
		const events = await CalendarRepository.findAllBetweenTwoTimestamps({
			// the client resolves the default week from its own clock, which around the week boundary
			// can be a full week off the server's, so fetch wide enough for every timezone's current week
			startTime: sub(weekStart, { days: DAYS_SHOWN_AT_A_TIME + 1 }),
			endTime: add(weekStart, { days: DAYS_SHOWN_AT_A_TIME * 2 + 1 }),
		});

		const filters = resolveFilters(
			parsedSearchParams.output,
			user?.preferences,
		);

		const canSaveAsDefault =
			user !== undefined &&
			!R.isDeepEqual(
				filters,
				user.preferences?.defaultCalendarFilters
					? v.parse(
							calendarFiltersSearchParamsSchema,
							user.preferences.defaultCalendarFilters,
						)
					: CalendarEvent.defaultFilters(),
			);

		return {
			eventTimes: CalendarEvent.applyFilters(events, filters),
			dateViewed,
			filters,
			canSaveAsDefault,
		};
	},
	"calendarWeek",
);

/** The upcoming LANs of `/calendar/lan-map`, the next one of each venue. */
export const lanMap = query(async () => {
	"use server";

	const lans = await CalendarRepository.findAllUpcomingWithVenue();

	return { lans: LanVenue.firstPerLocation(lans) };
}, "lanMap");

function resolveFilters(
	searchParams: SearchParamsValues<typeof calendarSearchParams.shape>,
	preferences?: UserPreferences | null,
) {
	const parsed = R.pick(searchParams, [...CalendarEvent.FILTERS_KEYS]);

	// the user cleared or edited the filters, so the URL is the whole truth even when empty
	if (!searchParams.useDefaults) {
		return parsed;
	}

	if (!CalendarEvent.isDefaultFilters(parsed)) {
		return parsed;
	}

	if (preferences?.defaultCalendarFilters) {
		// make sure the saved values still match current reality
		return v.parse(
			calendarFiltersSearchParamsSchema,
			preferences.defaultCalendarFilters,
		);
	}

	return CalendarEvent.defaultFilters();
}
