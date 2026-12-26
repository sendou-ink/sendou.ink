import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For, Show } from "solid-js";
import { BuildCard } from "~/components/BuildCard";
import { EmptyState } from "~/components/EmptyState";
import { Flipper } from "~/components/Flipper";
import { useUser } from "~/features/auth/core/user";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { canonicalWeaponSplId } from "~/modules/in-game-lists/weapon-ids";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { weaponNameSlugToId } from "~/utils/english-weapon-names";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import {
	BUILDS_PAGE,
	navIconUrl,
	outlinedMainWeaponImageUrl,
	weaponBuildPage,
} from "~/utils/urls";
import * as queries from "../api/build-queries";
import { buildsSearchParams } from "../builds-search-params";
import type { BuildWeaponWithTop500Info } from "../builds-types";
import {
	BuildFiltersLayout,
	ClearFiltersButton,
} from "../components/BuildFilters";
import { BuildStack } from "../components/BuildStack";
import { WeaponBuildsLayout } from "../components/WeaponBuildsLayout";
import * as BuildAbilities from "../core/BuildAbilities";
import styles from "./builds_.$slug.module.css";

export const route = defineFileRoute("/builds/:slug", {
	preload: ({ params, location }) => {
		void queries.weaponsWithBuildCount();
		void queries.weaponBuilds(
			params.slug,
			buildsSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

// xxx: do we want something different for the handle stuff?
export const handle: SendouRouteHandle = {
	i18n: ["weapons", "builds", "gear", "analyzer"],
	breadcrumb: ({ match }) => {
		const weaponId = weaponNameSlugToId(match.params.slug);

		return [
			{
				imgPath: navIconUrl("builds"),
				href: BUILDS_PAGE,
				type: "IMAGE",
			},
			...(weaponId === null
				? []
				: [
						{
							imgPath: outlinedMainWeaponImageUrl(weaponId),
							href: weaponBuildPage(match.params.slug!),
							type: "IMAGE" as const,
						},
					]),
		];
	},
};

type WeaponBuild = Awaited<
	ReturnType<typeof queries.weaponBuilds>
>["builds"][number];

function BuildCards(props: { builds: WeaponBuild[]; weaponId: MainWeaponId }) {
	const user = useUser();
	const [expandedOwnerIds, setExpandedOwnerIds] = createSignal<
		ReadonlySet<number>
	>(new Set());

	const toggleExpanded = (ownerId: number) =>
		setExpandedOwnerIds((ownerIds) => {
			const newOwnerIds = new Set(ownerIds);
			if (newOwnerIds.has(ownerId)) {
				newOwnerIds.delete(ownerId);
			} else {
				newOwnerIds.add(ownerId);
			}

			return newOwnerIds;
		});

	const groups = createMemo(() => groupByOwner(props.builds));
	const sortAbilities = () => !user()?.preferences.disableBuildAbilitySorting;

	const card = (build: () => WeaponBuild) => (stackToggle: JSX.Element) => {
		// spread once per change: an inline literal is rebuilt on every prop read
		const cardBuild = createMemo(() => ({
			...build(),
			abilities: sortAbilities()
				? BuildAbilities.sort(build().abilities)
				: build().abilities,
			weapons: viewedWeaponFirst(build().weapons, props.weaponId),
		}));
		const owner = createMemo(() => ({
			...build().owner,
			plusTier: build().plusTier,
		}));

		return (
			<BuildCard
				build={cardBuild()}
				owner={owner()}
				ownerAction={stackToggle}
				canEdit={false}
			/>
		);
	};

	return (
		<Flipper flipKey={expandedOwnerIds()} class={styles.buildsContainer}>
			<For each={groups()} keyed={(group) => group[0].id}>
				{(group) => {
					const build = () => group()[0];
					const otherBuilds = () => group().slice(1);
					const isExpanded = () => expandedOwnerIds().has(build().owner.id);
					const stack = createMemo(() =>
						otherBuilds().length > 0
							? {
									buildIds: otherBuilds().map((b) => b.id),
									isExpanded: isExpanded(),
									onToggle: () => toggleExpanded(build().owner.id),
								}
							: undefined,
					);

					return (
						<>
							<BuildStack buildId={build().id} stack={stack()}>
								{card(build)}
							</BuildStack>
							<Show when={isExpanded()}>
								<For each={otherBuilds()} keyed={(otherBuild) => otherBuild.id}>
									{(otherBuild) => (
										<BuildStack buildId={otherBuild().id}>
											{card(otherBuild)}
										</BuildStack>
									)}
								</For>
							</Show>
						</>
					);
				}}
			</For>
		</Flipper>
	);
}

export default function WeaponsBuildsPage(props: RouteProps<"/builds/:slug">) {
	const { t } = useTranslation(["common", "builds", "weapons"]);
	const [params, setParams] = useSearchParamsTyped(buildsSearchParams);
	const locationParams = useLocationSearchParams(buildsSearchParams);
	const page = createMemo(() =>
		queries.weaponBuilds(props.params.slug, locationParams()),
	);
	const weaponId = () => page().weaponId;
	const weaponName = () => t(`weapons:MAIN_${weaponId()}`);

	useMetaTags(() => ({
		title: `${weaponName()} builds`,
		ogTitle: `${weaponName()} Splatoon 3 builds`,
		description: `Collection of ${weaponName()} builds from the top competitive players. Find the best combination of abilities and level up your gameplay.`,
		image: ogPageImage("builds"),
	}));

	const pagination = useSearchParamPagination({
		definition: buildsSearchParams,
		currentPage: () => page().currentPage,
		pagesCount: () => page().pagesCount,
	});

	const hasFilters = () =>
		params().abilities.length > 0 ||
		params().mode !== null ||
		params().date !== null;
	const clearFilters = () =>
		setParams({ abilities: [], mode: null, date: null });

	return (
		<WeaponBuildsLayout weaponId={weaponId()} selectedTab="builds">
			<BuildFiltersLayout
				values={{
					abilities: params().abilities,
					mode: params().mode,
					date: params().date,
				}}
				onChange={setParams}
				onClearAll={clearFilters}
				filteredBuildsCount={page().filteredBuildsCount}
				pagination={{
					currentPage: pagination.currentPage(),
					pagesCount: pagination.pagesCount(),
					setPage: pagination.setPage,
					nextPage: pagination.nextPage,
					previousPage: pagination.previousPage,
				}}
			>
				<Show
					when={page().builds.length > 0}
					fallback={
						<EmptyState
							navItem="builds"
							action={
								hasFilters() ? (
									<ClearFiltersButton onClick={clearFilters} />
								) : null
							}
						>
							{hasFilters()
								? t("builds:noBuildsMatchingFilters")
								: t("builds:noBuildsForWeapon")}
						</EmptyState>
					}
				>
					<BuildCards builds={page().builds} weaponId={weaponId()} />
				</Show>
			</BuildFiltersLayout>
		</WeaponBuildsLayout>
	);
}

function viewedWeaponFirst(
	weapons: Array<BuildWeaponWithTop500Info>,
	viewedWeaponId: MainWeaponId,
) {
	const isViewed = (weapon: BuildWeaponWithTop500Info) =>
		canonicalWeaponSplId(weapon.weaponSplId) === viewedWeaponId;

	return [...weapons.filter(isViewed), ...weapons.filter((w) => !isViewed(w))];
}

/** Groups in the order each owner first appears, so a stack takes the place of its owner's top build. */
function groupByOwner<T extends { owner: { id: number } }>(builds: T[]) {
	const groups = new Map<number, [T, ...T[]]>();
	for (const build of builds) {
		const group = groups.get(build.owner.id);
		if (group) {
			group.push(build);
		} else {
			groups.set(build.owner.id, [build]);
		}
	}

	return [...groups.values()];
}
