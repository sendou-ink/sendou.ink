import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import type { UserPreferences } from "~/db/tables-json";
import { getUser } from "~/features/auth/core/user.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { isDeepEqual } from "~/utils/deep-equal";
import { notFound } from "~/utils/http-errors.server";
import type { NoArgsQueryData } from "~/utils/types";
import * as CalendarRepository from "../CalendarRepository.server";
import { calendarFiltersSearchParamsSchema } from "../calendar-schemas";
import {
	type calendarSearchParams,
	calendarSearchParamsSchema,
	dayViewed,
} from "../calendar-search-params";
import * as CalendarEvent from "../core/CalendarEvent";
import * as CalendarWeek from "../core/CalendarWeek";
import * as LanVenue from "../core/LanVenue";

const EARLIEST_TIME_ZONE = "-12:00";
const LATEST_TIME_ZONE = "+14:00";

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

		const user = getUser();

		const dateViewed = dayViewed(parsedSearchParams.output);

		const events = await CalendarRepository.findAllBetweenTwoTimestamps(
			fetchedRange(dateViewed),
		);

		const filters = resolveFilters(
			parsedSearchParams.output,
			user?.preferences,
		);

		const canSaveAsDefault =
			user !== undefined &&
			!isDeepEqual(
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

export const lanMap = query(async () => {
	"use server";

	const lans = await CalendarRepository.findAllUpcomingWithVenue();

	return { lans: LanVenue.firstPerLocation(lans) };
}, "lanMap");

/**
 * The week viewed with a day of slack on each side, as the client shows it in its own timezone. The client also
 * resolves the default week, from its own clock: covers every week that is the current one in some timezone.
 */
function fetchedRange(dateViewed: Temporal.PlainDate | null) {
	const shownWeek = (date: Temporal.PlainDate) =>
		CalendarWeek.around(date).shown;

	const first = shownWeek(
		dateViewed ?? Temporal.Now.plainDateISO(EARLIEST_TIME_ZONE),
	)[0];
	const last = shownWeek(
		dateViewed ?? Temporal.Now.plainDateISO(LATEST_TIME_ZONE),
	).at(-1)!;

	return {
		startTime: startOfDayUTC(first.subtract({ days: 1 })),
		endTime: startOfDayUTC(last.add({ days: 2 })),
	};
}

function startOfDayUTC(date: Temporal.PlainDate) {
	return date.toZonedDateTime("UTC").toInstant();
}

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
