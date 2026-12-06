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
		loader: true,
	}),
	modesExact: SP.param(v.boolean(), {
		default: FILTER_DEFAULTS.modesExact,
		loader: true,
	}),
	games: SP.param(calendarFilterGamesArr, {
		default: FILTER_DEFAULTS.games,
		loader: true,
	}),
	preferredVersus: SP.param(calendarFilterPreferredVersusArr, {
		default: FILTER_DEFAULTS.preferredVersus,
		loader: true,
	}),
	preferredStartTime: SP.param(calendarFilterPreferredStartTime, {
		default: FILTER_DEFAULTS.preferredStartTime,
		loader: true,
	}),
	tagsIncluded: SP.param(calendarFilterTagsArr, {
		default: FILTER_DEFAULTS.tagsIncluded,
		loader: true,
	}),
	tagsExcluded: SP.param(calendarFilterTagsArr, {
		default: FILTER_DEFAULTS.tagsExcluded,
		loader: true,
	}),
	isSendou: SP.param(v.boolean(), {
		default: FILTER_DEFAULTS.isSendou,
		loader: true,
	}),
	isRanked: SP.param(v.boolean(), {
		default: FILTER_DEFAULTS.isRanked,
		loader: true,
	}),
	hasTrophy: SP.param(v.boolean(), {
		default: FILTER_DEFAULTS.hasTrophy,
		loader: true,
	}),
	minTeamCount: SP.param(v.pipe(v.number(), v.integer(), v.minValue(0)), {
		default: FILTER_DEFAULTS.minTeamCount,
		loader: true,
	}),
	minTier: SP.param(tierNumber, {
		default: FILTER_DEFAULTS.minTier,
		loader: true,
	}),
	maxTier: SP.param(tierNumber, {
		default: FILTER_DEFAULTS.maxTier,
		loader: true,
	}),
	orgsIncluded: SP.param(calendarFiltersPlainStringArr, {
		default: FILTER_DEFAULTS.orgsIncluded,
		loader: true,
	}),
	orgsExcluded: SP.param(calendarFiltersPlainStringArr, {
		default: FILTER_DEFAULTS.orgsExcluded,
		loader: true,
	}),
	authorIdsExcluded: SP.param(
		v.pipe(
			v.array(v.pipe(v.number(), v.integer(), v.gtValue(0))),
			v.maxLength(10),
		),
		{
			default: FILTER_DEFAULTS.authorIdsExcluded,
			loader: true,
		},
	),
	/** False once the user has edited the filters, making the URL win over their saved defaults. */
	useDefaults: SP.param(v.boolean(), { default: true, loader: true }),
	day: SP.param(v.nullable(dayNumber), { loader: true }),
	month: SP.param(v.nullable(monthNumber), { loader: true }),
	year: SP.param(v.nullable(yearNumber), { loader: true }),
});

export const calendarEventsSearchParams = SearchParams.define({
	view: SP.param(v.nullable(v.picklist(VIEW_FILTERS)), { loader: false }),
});

export const eventsFeedSearchParams = SearchParams.define({
	/** Secret of the user's personal feed, calendar apps have no session */
	token: SP.param(v.pipe(v.string(), v.maxLength(100)), {
		default: "",
		loader: true,
	}),
});

export const calendarNewSearchParams = SearchParams.define({
	eventId: SP.param(v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))), {
		loader: true,
	}),
	copyEventId: SP.param(
		v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
		{
			loader: true,
		},
	),
	tournament: SP.param(v.boolean(), {
		default: false,
		loader: true,
	}),
});

export const venueSearchSearchParams = SearchParams.define({
	q: SP.param(v.pipe(v.string(), v.maxLength(VENUE_SEARCH_QUERY_MAX_LENGTH)), {
		default: "",
		loader: true,
	}),
	/** Tournament being edited, whose editors may search without the right to add tournaments. */
	tournamentId: SP.param(
		v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
		{ loader: true },
	),
});
