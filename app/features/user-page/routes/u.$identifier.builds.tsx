import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import * as R from "remeda";
import {
	createMemo,
	createSignal,
	createUniqueId,
	For,
	Loading,
	lazy,
} from "solid-js";
import { BuildCard } from "~/components/BuildCard";
import { EmptyState } from "~/components/EmptyState";
import { SendouButton } from "~/components/elements/Button";
import type { FilterLayoutFilter } from "~/components/filter-layout/FilterLayout";
import { Image, WeaponImage } from "~/components/Image";
import { Input } from "~/components/Input";
import {
	ArrowDownNarrowWide,
	Crosshair,
	Eye,
	Lock,
	LockOpen,
	Search,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import {
	BuildFilterRadioGroup,
	BuildFilterRadioOption,
	BuildFiltersLayout,
	ClearFiltersButton,
} from "~/features/builds/components/BuildFilters";
import type { BuildVisibility } from "~/features/user-page/user-page-constants";
import { useMutation } from "~/hooks/useMutation";
import { useSearchParamPagination } from "~/hooks/useSearchParamPagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { filterWeapon } from "~/modules/in-game-lists/utils";
import { mainWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import { hasPermission } from "~/modules/permissions/utils";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { weaponCategoryUrl } from "~/utils/urls";
import * as mutations from "../api/user-build-mutations";
import * as queries from "../api/user-build-queries";
import { SubPageHeader } from "../components/SubPageHeader";
import { useUserPageLayoutData } from "../user-page-hooks";
import {
	userBuildsListSearchParams,
	userBuildsSearchParams,
} from "../user-page-search-params";
import styles from "./u.$identifier.builds.module.css";

export const route = defineFileRoute("/u/:identifier/builds", {
	preload: ({ params, location }) => {
		void queries.userBuilds(
			params.identifier,
			userBuildsListSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

const WEAPON_FILTER_COLLAPSED_COUNT = 8;

const BuildSortingDialog = lazy(
	() => import("../components/BuildSortingDialog"),
	{ export: "BuildSortingDialog" },
);

export const handle: SendouRouteHandle = {
	i18n: ["weapons", "builds", "gear", "analyzer"],
};

type UserBuilds = Awaited<ReturnType<typeof queries.userBuilds>>;

export default function UserBuildsPage(
	props: RouteProps<"/u/:identifier/builds">,
) {
	const { t } = useTranslation(["builds", "user", "common", "weapons"]);
	const user = useUser();
	const layoutData = useUserPageLayoutData();
	const [params, setParams] = useSearchParamsTyped(userBuildsSearchParams);
	const listParams = useLocationSearchParams(userBuildsListSearchParams);
	const data = createMemo(() =>
		queries.userBuilds(props.params.identifier, listParams()),
	);
	const deleteBuild = useMutation(mutations.deleteBuild);
	// here so closing the dialog mid-save doesn't dispose of the save
	const updateBuildSorting = useMutation(mutations.updateBuildSorting);
	const pagination = useSearchParamPagination({
		definition: userBuildsSearchParams,
		currentPage: () => data().currentPage,
		pagesCount: () => data().pagesCount,
	});

	const isOwnPage = () => user()?.id === layoutData().user.id;
	const changingSorting = () => params().sorting && isOwnPage();

	const closeSortingDialog = () => setParams({ sorting: false });

	const showVisibilityFilter = createMemo(() => data().counts.private > 0);

	const hasFilters = () =>
		params().weapon !== null ||
		(showVisibilityFilter() && params().visibility !== null) ||
		params().abilities.length > 0 ||
		params().mode !== null ||
		params().date !== null;
	const clearFilters = () =>
		setParams({
			weapon: null,
			visibility: null,
			abilities: [],
			mode: null,
			date: null,
		});

	// icons are getters so each panel rendering a filter gets its own element
	const weaponFilter: FilterLayoutFilter = {
		key: "weapon",
		get name() {
			return t("builds:filters.weapon");
		},
		get icon() {
			return <Crosshair />;
		},
		get formattedValue() {
			const weapon = params().weapon;
			return weapon !== null ? t(`weapons:MAIN_${weapon}`) : null;
		},
		testId: "weapon-filter",
		content: () => (
			<WeaponFilter
				counts={data().counts}
				weapon={params().weapon}
				onChange={(newWeapon) => setParams({ weapon: newWeapon })}
			/>
		),
	};
	const visibilityFilter: FilterLayoutFilter = {
		key: "visibility",
		get name() {
			return t("builds:filters.visibility");
		},
		get icon() {
			return <Eye />;
		},
		get formattedValue() {
			const visibility = params().visibility;
			return visibility !== null
				? t(`builds:stats.${visibility === "PUBLIC" ? "public" : "private"}`)
				: null;
		},
		testId: "visibility-filter",
		content: () => (
			<VisibilityFilter
				counts={data().counts}
				visibility={params().visibility}
				onChange={(newVisibility) => setParams({ visibility: newVisibility })}
			/>
		),
	};
	const leadingFilters = () =>
		showVisibilityFilter() ? [weaponFilter, visibilityFilter] : [weaponFilter];

	const buildCards = () =>
		data().builds.length > 0 ? (
			<div class={styles.buildsContainer}>
				<For each={data().builds} keyed={(build) => build.id}>
					{(build) => (
						<BuildCard
							build={build()}
							owner={layoutData().user}
							showOwner={false}
							canEdit={hasPermission(build(), "EDIT", user())}
							onDelete={() => void deleteBuild(build().id)}
						/>
					)}
				</For>
			</div>
		) : (
			<EmptyState
				navItem="builds"
				action={
					hasFilters() ? <ClearFiltersButton onClick={clearFilters} /> : null
				}
			>
				{hasFilters() ? t("noBuildsMatchingFilters") : t("noBuilds")}
			</EmptyState>
		);

	return (
		<div class="stack lg">
			{changingSorting() ? (
				<Loading fallback={null}>
					<BuildSortingDialog
						initialSorting={data().buildSorting}
						close={closeSortingDialog}
						save={(buildSorting) => void updateBuildSorting(buildSorting)}
					/>
				</Loading>
			) : null}
			<SubPageHeader user={layoutData().user} title={t("common:pages.builds")}>
				{isOwnPage() && data().counts.total > 0 ? (
					<SendouButton
						onClick={() => setParams({ sorting: true })}
						size="small"
						variant="outlined"
						icon={<ArrowDownNarrowWide />}
						data-testid="change-sorting-button"
					>
						{t("user:builds.sorting.changeButton")}
					</SendouButton>
				) : null}
			</SubPageHeader>
			{data().counts.total > 0 ? (
				<BuildFiltersLayout
					values={{
						abilities: params().abilities,
						mode: params().mode,
						date: params().date,
					}}
					onChange={setParams}
					onClearAll={clearFilters}
					leadingFilters={leadingFilters()}
					filteredBuildsCount={data().filteredBuildsCount}
					pagination={{
						currentPage: pagination.currentPage(),
						pagesCount: pagination.pagesCount(),
						setPage: pagination.setPage,
						nextPage: pagination.nextPage,
						previousPage: pagination.previousPage,
					}}
				>
					{buildCards()}
				</BuildFiltersLayout>
			) : (
				buildCards()
			)}
		</div>
	);
}

function WeaponFilter(props: {
	counts: UserBuilds["counts"];
	weapon: MainWeaponId | null;
	onChange: (weapon: MainWeaponId | null) => void;
}) {
	const { t } = useTranslation(["weapons", "builds", "common"]);
	const name = createUniqueId();
	const [searchTerm, setSearchTerm] = createSignal("");
	const [showAll, setShowAll] = createSignal(false);

	const buildCount = (weaponId: MainWeaponId) =>
		props.counts.byWeaponId[weaponId] ?? 0;
	const weaponIdsByBuildCount = () =>
		R.sortBy(
			mainWeaponIds.filter((weaponId) => buildCount(weaponId) > 0),
			[buildCount, "desc"],
		);
	const isCollapsible = () =>
		weaponIdsByBuildCount().length > WEAPON_FILTER_COLLAPSED_COUNT;
	const isSearching = () => searchTerm() !== "";

	const shownWeaponIds = () =>
		isSearching()
			? weaponIdsByBuildCount().filter((weaponId) =>
					filterWeapon({
						weapon: { type: "MAIN", id: weaponId },
						weaponName: t(`weapons:MAIN_${weaponId}`),
						searchTerm: searchTerm(),
					}),
				)
			: weaponIdsByBuildCount().filter(
					(weaponId, i) =>
						showAll() ||
						i < WEAPON_FILTER_COLLAPSED_COUNT ||
						weaponId === props.weapon,
				);
	const hasHiddenWeapons = () =>
		!isSearching() && shownWeaponIds().length < weaponIdsByBuildCount().length;

	return (
		<div class="stack sm">
			{isCollapsible() ? (
				<Input
					type="search"
					value={searchTerm()}
					onChange={(e) => setSearchTerm(e.currentTarget.value)}
					placeholder={t("common:forms.weaponSearch.search.placeholder")}
					aria-label={t("common:forms.weaponSearch.search.placeholder")}
					icon={<Search aria-hidden="true" />}
					testId="weapon-filter-search"
				/>
			) : null}
			<BuildFilterRadioGroup label={t("builds:filters.weapon")}>
				<BuildFilterRadioOption
					name={name}
					checked={props.weapon === null}
					onChange={() => props.onChange(null)}
					icon={<Image path={weaponCategoryUrl("SHOOTERS")} size={20} alt="" />}
					sub={String(props.counts.total)}
				>
					{t("builds:filters.weapon.any")}
				</BuildFilterRadioOption>
				<For each={shownWeaponIds()}>
					{(weaponId) => (
						<BuildFilterRadioOption
							name={name}
							checked={props.weapon === weaponId}
							onChange={() => props.onChange(weaponId)}
							icon={
								<WeaponImage weaponSplId={weaponId} variant="badge" size={20} />
							}
							sub={String(buildCount(weaponId))}
						>
							{t(`weapons:MAIN_${weaponId}`)}
						</BuildFilterRadioOption>
					)}
				</For>
			</BuildFilterRadioGroup>
			{isSearching() && shownWeaponIds().length === 0 ? (
				<div class="text-xs text-lighter text-center">
					{t("common:noResults")}
				</div>
			) : null}
			{hasHiddenWeapons() ? (
				<SendouButton
					variant="minimal"
					size="small"
					onClick={() => setShowAll(true)}
				>
					{t("common:actions.showAll")} ({weaponIdsByBuildCount().length})
				</SendouButton>
			) : null}
		</div>
	);
}

function VisibilityFilter(props: {
	counts: UserBuilds["counts"];
	visibility: BuildVisibility | null;
	onChange: (visibility: BuildVisibility | null) => void;
}) {
	const { t } = useTranslation(["builds"]);
	const name = createUniqueId();

	return (
		<BuildFilterRadioGroup label={t("builds:filters.visibility")}>
			<BuildFilterRadioOption
				name={name}
				checked={props.visibility === null}
				onChange={() => props.onChange(null)}
				sub={String(props.counts.total)}
			>
				{t("builds:stats.all")}
			</BuildFilterRadioOption>
			<BuildFilterRadioOption
				name={name}
				checked={props.visibility === "PUBLIC"}
				onChange={() => props.onChange("PUBLIC")}
				icon={<LockOpen size={16} />}
				sub={String(props.counts.total - props.counts.private)}
			>
				{t("builds:stats.public")}
			</BuildFilterRadioOption>
			<BuildFilterRadioOption
				name={name}
				checked={props.visibility === "PRIVATE"}
				onChange={() => props.onChange("PRIVATE")}
				icon={<Lock size={16} />}
				sub={String(props.counts.private)}
			>
				{t("builds:stats.private")}
			</BuildFilterRadioOption>
		</BuildFilterRadioGroup>
	);
}
