import * as v from "valibot";
import {
	BEST_TIER_NUMBER,
	WORST_TIER_NUMBER,
} from "~/features/tournament/core/tiering";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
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

// plain number schemas, not `dayMonthYear`'s coercing ones: SP.param derives the encoding from the base type and coerces itself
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

export const calendarSearchParams = SearchParams.define({
	modes: SP.param(calendarFilterModesArr, {
		default: FILTER_DEFAULTS.modes,
	}),
	modesExact: SP.param(v.boolean(), {
		default: FILTER_DEFAULTS.modesExact,
	}),
	games: SP.param(calendarFilterGamesArr, {
		default: FILTER_DEFAULTS.games,
	}),
	preferredVersus: SP.param(calendarFilterPreferredVersusArr, {
		default: FILTER_DEFAULTS.preferredVersus,
	}),
	preferredStartTime: SP.param(calendarFilterPreferredStartTime, {
		default: FILTER_DEFAULTS.preferredStartTime,
	}),
	tagsIncluded: SP.param(calendarFilterTagsArr, {
		default: FILTER_DEFAULTS.tagsIncluded,
	}),
	tagsExcluded: SP.param(calendarFilterTagsArr, {
		default: FILTER_DEFAULTS.tagsExcluded,
	}),
	isSendou: SP.param(v.boolean(), {
		default: FILTER_DEFAULTS.isSendou,
	}),
	isRanked: SP.param(v.boolean(), {
		default: FILTER_DEFAULTS.isRanked,
	}),
	hasTrophy: SP.param(v.boolean(), {
		default: FILTER_DEFAULTS.hasTrophy,
	}),
	minTeamCount: SP.param(v.pipe(v.number(), v.integer(), v.minValue(0)), {
		default: FILTER_DEFAULTS.minTeamCount,
	}),
	minTier: SP.param(tierNumber, {
		default: FILTER_DEFAULTS.minTier,
	}),
	maxTier: SP.param(tierNumber, {
		default: FILTER_DEFAULTS.maxTier,
	}),
	orgsIncluded: SP.param(calendarFiltersPlainStringArr, {
		default: FILTER_DEFAULTS.orgsIncluded,
	}),
	orgsExcluded: SP.param(calendarFiltersPlainStringArr, {
		default: FILTER_DEFAULTS.orgsExcluded,
	}),
	authorIdsExcluded: SP.param(
		v.pipe(
			v.array(v.pipe(v.number(), v.integer(), v.gtValue(0))),
			v.maxLength(10),
		),
		{
			default: FILTER_DEFAULTS.authorIdsExcluded,
		},
	),
	/** False once the user has edited the filters, making the URL win over their saved defaults. */
	useDefaults: SP.param(v.boolean(), { default: true }),
	day: SP.param(v.nullable(dayNumber)),
	month: SP.param(v.nullable(monthNumber)),
	year: SP.param(v.nullable(yearNumber)),
});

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
