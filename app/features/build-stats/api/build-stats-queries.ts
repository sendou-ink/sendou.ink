import { cachified } from "@epic-web/cachified";
import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import { RECENT_PATCHES } from "~/features/builds/builds-constants";
import { buildsWeaponIdFromSlug } from "~/features/builds/core/builds-weapon.server";
import {
	weaponCategories,
	weaponIdToCategory,
} from "~/modules/in-game-lists/weapon-ids";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { cache, ttl } from "~/utils/cache.server";
import { invariant } from "~/utils/invariant";
import {
	ANY_TIME,
	BUILD_STATS_CACHE_CONTROL,
	DEFAULT_UPDATED_SINCE,
} from "../build-stats-constants";
import type { buildStatsSearchParams } from "../build-stats-search-params";
import { abilityStats, popularBuilds } from "../build-stats-utils";

// the results are kept in memory per date, so a date the filter doesn't offer must not make a cache key of its own
const SELECTABLE_DATES = new Set<unknown>([
	ANY_TIME,
	...RECENT_PATCHES.map((patch) => patch.date),
]);

/** The date filter's value of {@link buildStatsSearchParams}, `null` when none is selected. */
type BuildStatsDate = SearchParamsValues<
	typeof buildStatsSearchParams.shape
>["date"];

/** The weapon's ability point averages, distributions and main-only ability usage against every weapon's. */
export const weaponAbilityStats = query(
	async (slug: string, selectedDate: BuildStatsDate) => {
		"use server";

		const weaponId = buildsWeaponIdFromSlug(slug);
		const category = weaponIdToCategory(weaponId);

		const statsSince = async (since: string) => {
			const updatedSince = since === ANY_TIME ? null : since;

			const allAbilityPointSums = await cachified({
				key: `all-ability-point-sums-${since}`,
				cache,
				ttl: ttl(Number.POSITIVE_INFINITY),
				getFreshValue: () =>
					BuildRepository.findAllAbilityPointSums(updatedSince),
			});

			const weaponAbilityPointCounts = await cachified({
				key: `ability-point-counts-${category}-${since}`,
				cache,
				ttl: ttl(Number.POSITIVE_INFINITY),
				getFreshValue: () => {
					const categoryWeaponIds = weaponCategories.find(
						(weaponCategory) => weaponCategory.name === category,
					)?.weaponIds;
					invariant(categoryWeaponIds, `No weapons for category ${category}`);

					return BuildRepository.findAbilityPointCountsByWeaponIds({
						weaponIds: [...categoryWeaponIds],
						updatedSince,
					});
				},
			});

			return abilityStats({
				weaponId,
				allAbilityPointSums,
				weaponAbilityPointCounts,
			});
		};

		const { value: stats, date } = await withDefaultDate(
			selectedDate,
			statsSince,
			(candidate) => candidate.weaponBuildsCount === 0,
		);

		return respond(
			{ weaponId, stats, date },
			{ headers: { "Cache-Control": BUILD_STATS_CACHE_CONTROL } },
		);
	},
	"weaponAbilityStats",
);

/** The weapon's most popular ability combinations, the staples among them and how varied its builds are. */
export const weaponPopularBuilds = query(
	async (slug: string, selectedDate: BuildStatsDate) => {
		"use server";

		const weaponId = buildsWeaponIdFromSlug(slug);

		const popularSince = (since: string) =>
			cachified({
				key: `popular-builds-${weaponId}-${since}`,
				cache,
				ttl: ttl(Number.POSITIVE_INFINITY),
				async getFreshValue() {
					return popularBuilds(
						await BuildRepository.findNewestBuildPerOwnerByWeaponId({
							weaponId,
							updatedSince: since === ANY_TIME ? null : since,
						}),
					);
				},
			});

		const { value: popular, date } = await withDefaultDate(
			selectedDate,
			popularSince,
			(candidate) => candidate.builds.length === 0,
		);

		return respond(
			{ weaponId, popular, date },
			{ headers: { "Cache-Control": BUILD_STATS_CACHE_CONTROL } },
		);
	},
	"weaponPopularBuilds",
);

async function withDefaultDate<T>(
	selected: string | null,
	since: (date: string) => Promise<T>,
	isEmpty: (value: T) => boolean,
) {
	const known = SELECTABLE_DATES.has(selected) ? selected : null;
	const date = known ?? DEFAULT_UPDATED_SINCE;
	const value = await since(date);
	if (known || !isEmpty(value)) return { value, date };

	return { value: await since(ANY_TIME), date: ANY_TIME };
}
