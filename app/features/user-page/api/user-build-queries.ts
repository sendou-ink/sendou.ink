import { query } from "@solidjs/router";
import * as v from "valibot";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import { BUILDS_PAGE_SIZE } from "~/features/builds/builds-constants";
import type { WeaponPoolItem } from "~/form/fields/WeaponPoolFormField";
import type { Ability, MainWeaponId } from "~/modules/in-game-lists/types";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { notFound, notFoundIfNullish } from "~/utils/http-errors.server";
import { paginateQuery } from "~/utils/pagination.server";
import { userBuildsPage } from "~/utils/urls";
import * as UserRepository from "../UserRepository.server";
import type { newBuildBaseSchema } from "../user-page-schemas";
import {
	userBuildsListSearchParams,
	userBuildsListSearchParamsSchema,
	type userBuildsNewSearchParams,
} from "../user-page-search-params";

/**
 * A page of the user's builds matching the filters of the page's {@link userBuildsListSearchParams}, in the order
 * they picked, their private builds included on their own page. A 404 for a user with no builds to show, and a page
 * past the last redirects to the last.
 */
export const userBuilds = query(
	async (
		identifier: string,
		searchParams: SearchParamsValues<typeof userBuildsListSearchParams.shape>,
	) => {
		"use server";

		const parsedSearchParams = v.safeParse(
			userBuildsListSearchParamsSchema,
			searchParams,
		);
		if (!parsedSearchParams.success) notFound();
		const { page, ...filters } = parsedSearchParams.output;
		const { weapon, visibility, ...sharedFilters } = filters;

		const viewer = getUser();
		const pageUser = notFoundIfNullish(
			await UserRepository.findPageUserByIdentifier(identifier),
		);
		const isOwnPage = viewer?.id === pageUser.id;

		const user = notFoundIfNullish(
			await UserRepository.findBuildFieldsByUserId(pageUser.id),
		);
		const counts = await BuildRepository.countsByUserId(pageUser.id, {
			showPrivate: isOwnPage,
		});

		if (counts.total === 0 && !isOwnPage) {
			notFound();
		}

		const { builds, totalCount } = await BuildRepository.findPageByUserId({
			userId: pageUser.id,
			showPrivate: isOwnPage,
			filters: {
				...sharedFilters,
				weaponId: weapon,
				// the filter only shows when there are private builds to tell apart
				visibility: counts.private > 0 ? visibility : null,
			},
			sorting: { buildSorting: user.buildSorting, weaponPool: user.weapons },
			page,
			sortAbilities:
				!isOwnPage && !viewer?.preferences?.disableBuildAbilitySorting,
		});

		return {
			buildSorting: user.buildSorting,
			builds,
			filteredBuildsCount: totalCount,
			...paginateQuery({
				page,
				pageSize: BUILDS_PAGE_SIZE,
				totalCount,
				pageHref: (lastPage) =>
					userBuildsListSearchParams.href(userBuildsPage(pageUser), {
						...filters,
						page: lastPage,
					}),
			}),
			counts,
		};
	},
	"userBuilds",
);

type NewBuildDefaultValues = Partial<v.InferOutput<typeof newBuildBaseSchema>>;

/**
 * What the viewer's build form starts from: the build of `buildId` they edit, or a new build of the weapon and
 * abilities given (e.g. from the analyzer). Also the abilities they have put on each gear piece in their builds,
 * which the form fills in when the gear is picked.
 */
export const buildForm = query(
	async (
		params: SearchParamsValues<typeof userBuildsNewSearchParams.shape>,
	) => {
		"use server";

		const user = requireUser();

		const usersBuilds = await BuildRepository.findAllByUserId(user.id, {
			showPrivate: true,
		});
		const buildToEdit = usersBuilds.find((b) => b.id === params.buildId);

		const gearIdToAbilities: Record<
			string,
			[Ability, Ability, Ability, Ability]
		> = {};
		for (const build of usersBuilds) {
			gearIdToAbilities[`HEAD_${build.headGearSplId}`] = build.abilities[0];
			gearIdToAbilities[`CLOTHES_${build.clothesGearSplId}`] =
				build.abilities[1];
			gearIdToAbilities[`SHOES_${build.shoesGearSplId}`] = build.abilities[2];
		}

		return {
			defaultValues: resolveDefaultValues(params, buildToEdit),
			gearIdToAbilities,
		};
	},
	"buildForm",
);

function resolveDefaultValues(
	params: SearchParamsValues<typeof userBuildsNewSearchParams.shape>,
	buildToEdit:
		| Awaited<ReturnType<typeof BuildRepository.findAllByUserId>>[number]
		| undefined,
): NewBuildDefaultValues | null {
	const weapons = resolveDefaultWeapons();
	const abilities = buildToEdit?.abilities ?? params.build;

	if (!buildToEdit && weapons.length === 0 && !abilities) {
		return null;
	}

	return {
		buildToEditId: buildToEdit?.id,
		weapons,
		head: buildToEdit?.headGearSplId,
		clothes: buildToEdit?.clothesGearSplId,
		shoes: buildToEdit?.shoesGearSplId,
		abilities,
		title: buildToEdit?.title,
		description: buildToEdit?.description ?? null,
		modes: buildToEdit?.modes ?? [],
		isPrivate: Boolean(buildToEdit?.isPrivate),
	};

	function resolveDefaultWeapons(): WeaponPoolItem[] {
		if (buildToEdit) {
			return buildToEdit.weapons.map((wpn) => ({
				id: wpn.weaponSplId,
				isFavorite: false,
			}));
		}

		if (typeof params.weapon === "number") {
			return [{ id: params.weapon as MainWeaponId, isFavorite: false }];
		}

		return [];
	}
}
