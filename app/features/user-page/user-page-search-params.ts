import * as v from "valibot";
import { ART_SOURCES } from "~/features/art/art-types";
import { serializedBuildCodec } from "~/features/build-analyzer/analyzer-search-params";
import { EMPTY_BUILD } from "~/features/builds/builds-constants";
import {
	buildListParams,
	buildListSearchParamsSchema,
} from "~/features/builds/builds-search-params";
import * as Seasons from "~/features/mmr/core/Seasons";
import {
	BEST_TIER_NUMBER,
	TIER_NUMBERS,
	WORST_TIER_NUMBER,
} from "~/features/tournament/core/tiering";
import { mainWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { localTimeZone } from "~/utils/dates";
import { numericEnum } from "~/utils/schema";
import {
	BUILD_VISIBILITIES,
	RESULT_PLACEMENT_FILTERS,
	RESULT_SOURCES,
	RESULTS_FIRST_YEAR,
	SEASON_RESULT_SOURCES,
	SEASON_STATS_TABS,
	SEASONS_STAFF_DIALOGS,
} from "./user-page-constants";

const resultYear = v.pipe(
	v.number(),
	v.integer(),
	v.minValue(RESULTS_FIRST_YEAR),
	v.check((year) => year <= Temporal.Now.plainDateISO(localTimeZone()).year),
);

const resultsFilterName = v.nullable(
	v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(100)),
);

export const userResultsSearchParams = SearchParams.define({
	/** Only applies to users who have highlighted results. */
	highlightsOnly: SP.param(v.boolean(), {
		default: true,
		resets: ["page"],
	}),
	page: SP.page(),
	tournament: SP.param(resultsFilterName, {
		resets: ["page"],
	}),
	team: SP.param(resultsFilterName, {
		resets: ["page"],
	}),
	mate: SP.param(v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))), {
		resets: ["page"],
	}),
	minTier: SP.param(numericEnum(TIER_NUMBERS), {
		default: BEST_TIER_NUMBER,
		resets: ["page"],
	}),
	maxTier: SP.param(numericEnum(TIER_NUMBERS), {
		default: WORST_TIER_NUMBER,
		resets: ["page"],
	}),
	maxPlacement: SP.param(v.nullable(numericEnum(RESULT_PLACEMENT_FILTERS)), {
		resets: ["page"],
	}),
	fromYear: SP.param(v.nullable(resultYear), {
		resets: ["page"],
		timeDependent: true,
	}),
	toYear: SP.param(v.nullable(resultYear), {
		resets: ["page"],
		timeDependent: true,
	}),
	source: SP.param(v.picklist(RESULT_SOURCES), {
		default: "ALL",
		resets: ["page"],
	}),
	minParticipantCount: SP.param(
		v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(9999)),
		{
			default: 0,
			resets: ["page"],
		},
	),
});

const startedSeason = v.pipe(
	v.number(),
	v.integer(),
	v.check((nth) => Seasons.allStarted().includes(nth)),
);

const startedSeasonParam = SP.param(v.nullable(startedSeason), {
	timeDependent: true,
});

export const userSeasonsSearchParams = SearchParams.define({
	season: startedSeasonParam,
	staffDialog: SP.param(v.nullable(v.picklist(SEASONS_STAFF_DIALOGS))),
});

export const userSeasonResultsSearchParams = SearchParams.define({
	page: SP.page(),
	source: SP.param(v.picklist(SEASON_RESULT_SOURCES), {
		default: "ALL",
		resets: ["page"],
	}),
	season: startedSeasonParam,
});

export const userSeasonsStatsSearchParams = SearchParams.define({
	tab: SP.param(v.picklist(SEASON_STATS_TABS), {
		default: "overview",
	}),
	season: startedSeasonParam,
});

/** The decoded values of {@link userBuildsListSearchParams}, for the query taking them. */
export const userBuildsListSearchParamsSchema = v.object({
	...buildListSearchParamsSchema.entries,
	weapon: v.nullable(numericEnum(mainWeaponIds)),
	visibility: v.nullable(v.picklist(BUILD_VISIBILITIES)),
});

/** The filters and page of a user's builds page, what its builds query is called with. */
export const userBuildsListSearchParams = SearchParams.define({
	...buildListParams,
	weapon: SP.param(userBuildsListSearchParamsSchema.entries.weapon, {
		resets: ["page"],
	}),
	visibility: SP.param(userBuildsListSearchParamsSchema.entries.visibility, {
		resets: ["page"],
	}),
});

export const userBuildsSearchParams = SearchParams.define({
	...userBuildsListSearchParams.shape,
	sorting: SP.param(v.boolean(), { default: false }),
});

export const userArtSearchParams = SearchParams.define({
	source: SP.param(v.picklist(ART_SOURCES), { default: "ALL" }),
	tag: SP.param(v.nullable(v.string())),
});

export const userBuildsNewSearchParams = SearchParams.define({
	buildId: SP.param(v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0)))),
	weapon: SP.param(v.nullable(numericEnum(mainWeaponIds))),
	build: SP.custom(serializedBuildCodec, {
		default: EMPTY_BUILD,
	}),
});
