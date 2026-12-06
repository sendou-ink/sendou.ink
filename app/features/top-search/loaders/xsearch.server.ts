import { cachified } from "@epic-web/cachified";
import { hoursToMilliseconds } from "date-fns";
import type { LoaderFunctionArgs } from "react-router";
import { cache, ttl } from "~/utils/cache.server";
import { paginateItems } from "~/utils/remix.server";
import { PLACEMENTS_PAGE_SIZE } from "../top-search-constants";
import { topSearchSearchParams } from "../top-search-search-params";
import * as XRankPlacementRepository from "../XRankPlacementRepository.server";

// placements are imported by a separate process once a month, so a cache it can't clear is fine
const CACHE_TTL_MS = hoursToMilliseconds(1);

export const loader = async ({ request, url }: LoaderFunctionArgs) => {
	const availableMonthYears = await cachified({
		key: "xsearch-month-years",
		cache,
		ttl: ttl(CACHE_TTL_MS),
		getFreshValue: () => XRankPlacementRepository.findAllMonthYears(),
	});
	const { month: latestMonth, year: latestYear } = availableMonthYears[0];

	const { mode, region, month, year, page } =
		topSearchSearchParams.parse(request);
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

	const { items, currentPage, pagesCount } = paginateItems({
		url,
		page,
		pageSize: PLACEMENTS_PAGE_SIZE,
		items: placements,
	});

	return {
		placements: items,
		availableMonthYears,
		currentPage,
		pagesCount,
	};
};
