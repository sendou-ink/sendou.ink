import * as v from "valibot";
import {
	BEST_TIER_NUMBER,
	WORST_TIER_NUMBER,
} from "~/features/tournament/core/tiering";
import * as SearchParams from "~/modules/search-params/search-params";
import {
	type SearchParamsValues,
	SP,
} from "~/modules/search-params/search-params";
import { VENUE_SEARCH_QUERY_MAX_LENGTH } from "./calendar-constants";
import {
	calendarFilterGamesArr,
	calendarFilterModesArr,
	calendarFilterPreferredStartTime,
	calendarFilterPreferredVersusArr,
	calendarFiltersPlainStringArr,
	calendarFilterTagsArr,
} from "./calendar-schemas";
import * as CalendarEvent from "./core/CalendarEvent";

export const VIEW_FILTERS = [
	"registered",
	"hosting",
	"scrims",
	"team",
	"saved",
	"organization",
] as const;
export type ViewFilter = (typeof VIEW_FILTERS)[number];

const tierNumber = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(BEST_TIER_NUMBER),
	v.maxValue(WORST_TIER_NUMBER),
);

const dayNumber = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(1),
	v.maxValue(31),
);
const monthNumber = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(0),
	v.maxValue(11),
);
const yearNumber = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(2015),
	v.maxValue(2100),
);

const FILTER_DEFAULTS = CalendarEvent.defaultFilters();

/** The decoded values of {@link calendarSearchParams}, for the query taking them. */
export const calendarSearchParamsSchema = v.object({
	modes: calendarFilterModesArr,
	modesExact: v.boolean(),
	games: calendarFilterGamesArr,
	preferredVersus: calendarFilterPreferredVersusArr,
	preferredStartTime: calendarFilterPreferredStartTime,
	tagsIncluded: calendarFilterTagsArr,
	tagsExcluded: calendarFilterTagsArr,
	isSendou: v.boolean(),
	isRanked: v.boolean(),
	hasTrophy: v.boolean(),
	minTeamCount: v.pipe(v.number(), v.integer(), v.minValue(0)),
	minTier: tierNumber,
	maxTier: tierNumber,
	orgsIncluded: calendarFiltersPlainStringArr,
	orgsExcluded: calendarFiltersPlainStringArr,
	authorIdsExcluded: v.pipe(
		v.array(v.pipe(v.number(), v.integer(), v.gtValue(0))),
		v.maxLength(10),
	),
	useDefaults: v.boolean(),
	day: v.nullable(dayNumber),
	month: v.nullable(monthNumber),
	year: v.nullable(yearNumber),
});

const valueSchemas = calendarSearchParamsSchema.entries;

export const calendarSearchParams = SearchParams.define({
	modes: SP.param(valueSchemas.modes, {
		default: FILTER_DEFAULTS.modes,
	}),
	modesExact: SP.param(valueSchemas.modesExact, {
		default: FILTER_DEFAULTS.modesExact,
	}),
	games: SP.param(valueSchemas.games, {
		default: FILTER_DEFAULTS.games,
	}),
	preferredVersus: SP.param(valueSchemas.preferredVersus, {
		default: FILTER_DEFAULTS.preferredVersus,
	}),
	preferredStartTime: SP.param(valueSchemas.preferredStartTime, {
		default: FILTER_DEFAULTS.preferredStartTime,
	}),
	tagsIncluded: SP.param(valueSchemas.tagsIncluded, {
		default: FILTER_DEFAULTS.tagsIncluded,
	}),
	tagsExcluded: SP.param(valueSchemas.tagsExcluded, {
		default: FILTER_DEFAULTS.tagsExcluded,
	}),
	isSendou: SP.param(valueSchemas.isSendou, {
		default: FILTER_DEFAULTS.isSendou,
	}),
	isRanked: SP.param(valueSchemas.isRanked, {
		default: FILTER_DEFAULTS.isRanked,
	}),
	hasTrophy: SP.param(valueSchemas.hasTrophy, {
		default: FILTER_DEFAULTS.hasTrophy,
	}),
	minTeamCount: SP.param(valueSchemas.minTeamCount, {
		default: FILTER_DEFAULTS.minTeamCount,
	}),
	minTier: SP.param(valueSchemas.minTier, {
		default: FILTER_DEFAULTS.minTier,
	}),
	maxTier: SP.param(valueSchemas.maxTier, {
		default: FILTER_DEFAULTS.maxTier,
	}),
	orgsIncluded: SP.param(valueSchemas.orgsIncluded, {
		default: FILTER_DEFAULTS.orgsIncluded,
	}),
	orgsExcluded: SP.param(valueSchemas.orgsExcluded, {
		default: FILTER_DEFAULTS.orgsExcluded,
	}),
	authorIdsExcluded: SP.param(valueSchemas.authorIdsExcluded, {
		default: FILTER_DEFAULTS.authorIdsExcluded,
	}),
	/** False once the user has edited the filters, making the URL win over their saved defaults. */
	useDefaults: SP.param(valueSchemas.useDefaults, { default: true }),
	day: SP.param(valueSchemas.day),
	month: SP.param(valueSchemas.month),
	year: SP.param(valueSchemas.year),
});

type DayViewedParams = Pick<
	SearchParamsValues<typeof calendarSearchParams.shape>,
	"day" | "month" | "year"
>;

/** `null` when the URL doesn't name a day. */
export function dayViewed({ day, month, year }: DayViewedParams) {
	return day !== null && month !== null && year !== null
		? Temporal.PlainDate.from({ year, month: month + 1, day })
		: null;
}

/** The URL counts months from 0. */
export function dayViewedParams(date: Temporal.PlainDate) {
	return {
		day: date.day,
		month: date.month - 1,
		year: date.year,
	} satisfies DayViewedParams;
}

export const calendarEventsSearchParams = SearchParams.define({
	view: SP.param(v.nullable(v.picklist(VIEW_FILTERS))),
});

export const eventsFeedSearchParams = SearchParams.define({
	/** Secret of the user's personal feed, calendar apps have no session */
	token: SP.param(v.pipe(v.string(), v.maxLength(100)), {
		default: "",
	}),
});

export const calendarNewSearchParams = SearchParams.define({
	eventId: SP.param(v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0)))),
	copyEventId: SP.param(
		v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
	),
	tournament: SP.param(v.boolean(), {
		default: false,
	}),
});

export const venueSearchSearchParams = SearchParams.define({
	q: SP.param(v.pipe(v.string(), v.maxLength(VENUE_SEARCH_QUERY_MAX_LENGTH)), {
		default: "",
	}),
	/** Tournament being edited, whose editors may search without the right to add tournaments. */
	tournamentId: SP.param(
		v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
	),
});
