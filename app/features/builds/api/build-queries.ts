import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import {
	landingWeapons,
	viewerWeaponPoolIds,
} from "~/features/build-analyzer/core/weapon-landing.server";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { weaponSlug } from "~/utils/english-weapon-names";
import { redirect } from "~/utils/http";
import { weaponBuildPage } from "~/utils/urls";
import * as BuildRepository from "../BuildRepository.server";
import {
	BUILD_COUNTS_CACHE_CONTROL,
	BUILDS_PAGE_SIZE,
} from "../builds-constants";
import { buildsSearchParams } from "../builds-search-params";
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

/** The logged in viewer's weapon pool as canonical weapon ids, empty when logged out. */
export const viewerWeaponPool = query(async () => {
	"use server";

	return viewerWeaponPoolIds();
}, "viewerWeaponPool");

/**
 * A page of the weapon's builds matching the filters of the page's {@link buildsSearchParams}, abilities in the
 * order their authors picked. A page past the last redirects to the last.
 */
export const weaponBuilds = query(
	async (
		slug: string,
		{ page, ...filters }: SearchParamsValues<typeof buildsSearchParams.shape>,
	) => {
		"use server";

		const weaponId = buildsWeaponIdFromSlug(slug);

		const { builds, ownerCount, buildCount } =
			await BuildRepository.findPageByWeaponId({
				weaponId,
				filters,
				page,
				sortAbilities: false,
			});

		const pagesCount = Math.max(1, Math.ceil(ownerCount / BUILDS_PAGE_SIZE));
		if (page > pagesCount) {
			throw redirect(
				buildsSearchParams.href(
					weaponBuildPage(weaponSlug({ type: "MAIN", id: weaponId })),
					{ ...filters, page: pagesCount },
				),
			);
		}

		return {
			weaponId,
			builds,
			filteredBuildsCount: buildCount,
			currentPage: page,
			pagesCount,
		};
	},
	"weaponBuilds",
);
