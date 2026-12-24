import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import * as v from "valibot";
import { landingWeapons } from "~/features/build-analyzer/core/weapon-landing.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { weaponSlug } from "~/utils/english-weapon-names";
import { notFound, paginateQuery } from "~/utils/remix.server";
import { weaponBuildPage } from "~/utils/urls";
import * as BuildRepository from "../BuildRepository.server";
import {
	BUILD_COUNTS_CACHE_CONTROL,
	BUILDS_PAGE_SIZE,
} from "../builds-constants";
import {
	buildListSearchParamsSchema,
	buildsSearchParams,
} from "../builds-search-params";
import { buildsWeaponIdFromSlug } from "../core/builds-weapon.server";
import { cachedPublicBuildCounts } from "../core/public-build-counts.server";

/** Every weapon of `/builds` (alt skins excluded) with its kit and public build count. */
export const weaponsWithBuildCount = query(async () => {
	"use server";

	const buildCounts = await cachedPublicBuildCounts();

	return respond(
		landingWeapons().map((weapon) => ({
			...weapon,
			buildCount: buildCounts.get(weapon.id) ?? 0,
		})),
		{ headers: { "Cache-Control": BUILD_COUNTS_CACHE_CONTROL } },
	);
}, "weaponsWithBuildCount");

/**
 * A page of the weapon's builds matching the filters of the page's {@link buildsSearchParams}, abilities in the
 * order their authors picked. A page past the last redirects to the last.
 */
export const weaponBuilds = query(
	async (
		slug: string,
		searchParams: SearchParamsValues<typeof buildsSearchParams.shape>,
	) => {
		"use server";

		const parsedSearchParams = v.safeParse(
			buildListSearchParamsSchema,
			searchParams,
		);
		if (!parsedSearchParams.success) notFound();
		const { page, ...filters } = parsedSearchParams.output;

		const weaponId = buildsWeaponIdFromSlug(slug);

		const { builds, ownerCount, buildCount } =
			await BuildRepository.findPageByWeaponId({
				weaponId,
				filters,
				page,
				sortAbilities: false,
			});

		return {
			weaponId,
			builds,
			filteredBuildsCount: buildCount,
			...paginateQuery({
				page,
				pageSize: BUILDS_PAGE_SIZE,
				totalCount: ownerCount,
				pageHref: (lastPage) =>
					buildsSearchParams.href(
						weaponBuildPage(weaponSlug({ type: "MAIN", id: weaponId })),
						{ ...filters, page: lastPage },
					),
			}),
		};
	},
	"weaponBuilds",
);
