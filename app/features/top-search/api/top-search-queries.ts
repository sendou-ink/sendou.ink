import { cachified } from "@epic-web/cachified";
import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import { hoursToMilliseconds } from "date-fns";
import * as R from "remeda";
import * as v from "valibot";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { cache, ttl } from "~/utils/cache.server";
import {
	notFound,
	notFoundIfNullish,
	paginateQuery,
	parseParams,
} from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import {
	PLACEMENTS_PAGE_SIZE,
	TOP_SEARCH_CACHE_CONTROL,
} from "../top-search-constants";
import {
	topSearchSearchParams,
	topSearchSearchParamsSchema,
} from "../top-search-search-params";
import { topSearchPage } from "../top-search-urls";
import * as XRankPlacementRepository from "../XRankPlacementRepository.server";

// placements are imported by a separate process once a month, so a cache it can't clear is fine
const CACHE_TTL_MS = hoursToMilliseconds(1);

/** The months there are Top 500 placements of, newest first. */
export const topSearchMonthYears = query(async () => {
	"use server";

	return respond(await cachedMonthYears(), {
		headers: { "Cache-Control": TOP_SEARCH_CACHE_CONTROL },
	});
}, "topSearchMonthYears");

/**
 * A page of the Top 500 leaderboard of a mode, division and month (the newest by default). A page past the last
 * redirects to the last.
 */
export const topSearchPlacements = query(
	async (
		searchParams: SearchParamsValues<typeof topSearchSearchParams.shape>,
	) => {
		"use server";

		const parsedSearchParams = v.safeParse(
			topSearchSearchParamsSchema,
			searchParams,
		);
		if (!parsedSearchParams.success) notFound();
		const { mode, region, month, year, page } = parsedSearchParams.output;

		const availableMonthYears = await cachedMonthYears();
		const { month: latestMonth, year: latestYear } = availableMonthYears[0];

		const leaderboard = {
			mode,
			region,
			month: month ?? latestMonth,
			year: year ?? latestYear,
		};

		const isAvailable = availableMonthYears.some(
			(monthYear) =>
				monthYear.month === leaderboard.month &&
				monthYear.year === leaderboard.year,
		);

		const placements = isAvailable
			? await cachified({
					key: `xsearch-placements-${leaderboard.mode}-${leaderboard.region}-${leaderboard.month}-${leaderboard.year}`,
					cache,
					ttl: ttl(CACHE_TTL_MS),
					getFreshValue: () =>
						XRankPlacementRepository.findPlacementsOfMonth(leaderboard),
				})
			: [];

		const pagination = paginateQuery({
			page,
			pageSize: PLACEMENTS_PAGE_SIZE,
			totalCount: placements.length,
			pageHref: (lastPage) =>
				topSearchSearchParams.href(topSearchPage(), {
					...parsedSearchParams.output,
					page: lastPage,
				}),
		});

		return respond(
			{
				placements: placements.slice(
					(page - 1) * PLACEMENTS_PAGE_SIZE,
					page * PLACEMENTS_PAGE_SIZE,
				),
				...pagination,
			},
			{ headers: { "Cache-Control": TOP_SEARCH_CACHE_CONTROL } },
		);
	},
	"topSearchPlacements",
);

/** The player of `/xsearch/player/:id`: their Top 500 placements and the names they had in them. */
export const topSearchPlayer = query(async (playerId: string) => {
	"use server";

	const { id } = parseParams({ params: { id: playerId }, schema: idObject });

	const placements = notFoundIfNullish(
		await XRankPlacementRepository.findPlacementsByPlayerId(id),
	);

	const primaryName = placements[0].name;
	const aliases = R.unique(
		placements
			.map((placement) => placement.name)
			.filter((name) => name !== primaryName),
	);

	return {
		placements,
		names: {
			primary: primaryName,
			aliases,
		},
	};
}, "topSearchPlayer");

function cachedMonthYears() {
	return cachified({
		key: "xsearch-month-years",
		cache,
		ttl: ttl(CACHE_TTL_MS),
		getFreshValue: () => XRankPlacementRepository.findAllMonthYears(),
	});
}
