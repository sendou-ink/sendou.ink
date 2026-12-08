// twin-of: builds.$slug.tsx@302d5d115385
import type { JSX } from "@solidjs/web";
import type { MetaFunction } from "react-router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { BuildCard } from "~/components/BuildCard";
import { EmptyState } from "~/components/EmptyState";
import { Flipper } from "~/components/Flipper";
import { useLoaderData } from "~/glue/matches";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { canonicalWeaponSplId } from "~/modules/in-game-lists/weapon-ids";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { metaTags, ogPageImage, type SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	BUILDS_PAGE,
	navIconUrl,
	outlinedMainWeaponImageUrl,
	weaponBuildPage,
} from "~/utils/urls";
import { buildsSearchParams } from "../builds-search-params";
import type { BuildWeaponWithTop500Info } from "../builds-types";
import {
	BuildFiltersLayout,
	ClearFiltersButton,
} from "../components/BuildFilters";
import { BuildStack } from "../components/BuildStack";
import { WeaponBuildsLayout } from "../components/WeaponBuildsLayout";
import type { loader } from "../loaders/builds.$slug.server";
import styles from "./builds.$slug.module.css";

export const meta: MetaFunction<typeof loader> = (args) => {
	if (!args.loaderData) return [];

	return metaTags({
		title: `${args.loaderData.weaponName} builds`,
		ogTitle: `${args.loaderData.weaponName} Splatoon 3 builds`,
		description: `Collection of ${args.loaderData.weaponName} builds from the top competitive players. Find the best combination of abilities and level up your gameplay.`,
		image: ogPageImage("builds"),
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "builds", "gear", "analyzer"],
	breadcrumb: ({ match }) => {
		const data = match.loaderData as SerializeFrom<typeof loader> | undefined;

		if (!data) return [];

		return [
			{
				imgPath: navIconUrl("builds"),
				href: BUILDS_PAGE,
				type: "IMAGE",
			},
			{
				imgPath: outlinedMainWeaponImageUrl(data.weaponId),
				href: weaponBuildPage(data.slug),
				type: "IMAGE",
			},
		];
	},
};

type LoaderBuild = SerializeFrom<typeof loader>["builds"][number];

function BuildCards(props: { data: SerializeFrom<typeof loader> }) {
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

	const groups = createMemo(() => groupByOwner(props.data.builds));

	const card = (build: () => LoaderBuild) => (stackToggle: JSX.Element) => {
		// spread once per change: an inline literal is rebuilt on every prop read
		const cardBuild = createMemo(() => ({
			...build(),
			weapons: viewedWeaponFirst(build().weapons, props.data.weaponId),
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

					return (
						<>
							<BuildStack
								buildId={build().id}
								stack={
									otherBuilds().length > 0
										? {
												buildIds: otherBuilds().map((b) => b.id),
												isExpanded: isExpanded(),
												onToggle: () => toggleExpanded(build().owner.id),
											}
										: undefined
								}
							>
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

export default function WeaponsBuildsPage() {
	const data = useLoaderData<typeof loader>();
	const { t } = useTranslation(["common", "builds"]);
	const [params, setParams] = useSearchParamsTyped(buildsSearchParams);

	const pagination = useSearchParamPagination({
		definition: buildsSearchParams,
		currentPage: () => data.currentPage,
		pagesCount: () => data.pagesCount,
	});

	const hasFilters = () =>
		params().abilities.length > 0 ||
		params().mode !== null ||
		params().date !== null;
	const clearFilters = () =>
		setParams({ abilities: [], mode: null, date: null });

	return (
		<WeaponBuildsLayout
			weaponId={data.weaponId}
			weaponName={data.weaponName}
			slug={data.slug}
			buildsCount={data.buildsCount}
			selectedTab="builds"
		>
			<BuildFiltersLayout
				values={{
					abilities: params().abilities,
					mode: params().mode,
					date: params().date,
				}}
				onChange={setParams}
				onClearAll={clearFilters}
				filteredBuildsCount={data.filteredBuildsCount}
				pagination={{
					currentPage: pagination.currentPage(),
					pagesCount: pagination.pagesCount(),
					setPage: pagination.setPage,
					nextPage: pagination.nextPage,
					previousPage: pagination.previousPage,
				}}
			>
				<Show
					when={data.builds.length > 0}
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
					<BuildCards data={data} />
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
