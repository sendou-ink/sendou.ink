import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { BackLink } from "~/components/BackLink";
import { CircleBackdrop } from "~/components/CircleBackdrop";
import { EmptyState } from "~/components/EmptyState";
import {
	Image,
	OutlinedImage,
	SpecialWeaponImage,
	SubWeaponImage,
} from "~/components/Image";
import { Input } from "~/components/Input";
import { Search as SearchIcon } from "~/components/icons/lucide";
import { PageHeader } from "~/components/PageHeader";
import { WeaponPoolBanner } from "~/components/WeaponPoolBanner";
import type { AnyWeapon } from "~/features/build-analyzer/analyzer-types";
import { DESKTOP_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	MainWeaponId,
	SpecialWeaponId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import { filterWeapon } from "~/modules/in-game-lists/utils";
import {
	SPLAT_BOMB_ID,
	TRIZOOKA_ID,
	weaponCategories,
	weaponIdToArrayWithAlts,
	weaponIdToBaseWeaponId,
} from "~/modules/in-game-lists/weapon-ids";
import { useSearchParam } from "~/modules/search-params/hooks";
import {
	mainWeaponImageUrl,
	navIconUrl,
	weaponCategoryUrl,
} from "~/utils/urls";
import { whenAttached } from "~/utils/when-attached";
import styles from "./WeaponLanding.module.css";
import { weaponLandingSearchParams } from "./weapon-landing-search-params";

const DEFAULT_CATEGORY = weaponCategories[0].name;

type WeaponLandingCategory = NonNullable<
	ReturnType<typeof weaponLandingSearchParams.parse>["category"]
>;

type SubOrSpecialWeapon = Extract<AnyWeapon, { type: "SUB" | "SPECIAL" }>;

/** Location state accepted by the weapon landing (e.g. from a weapon page's back link). */
export interface WeaponLandingState {
	/** If set, the search is focused on load on desktop. */
	focusSearch?: boolean;
}

interface WeaponLandingWeapon {
	id: MainWeaponId;
	subWeaponId: SubWeaponId;
	specialWeaponId: SpecialWeaponId;
}

/** Weapon picker page: header, search, browse by category and quick links to the user's weapon pool. Selected category lives in the `category` search param. */
export function WeaponLanding<W extends WeaponLandingWeapon>(props: {
	title: JSX.Element;
	/** Where the header's back link leads, on narrow screens inside a category it leads back to the category list instead */
	backTo: string;
	/** Weapons to pick from, alt skins excluded */
	weapons: W[];
	weaponPoolIds: MainWeaponId[];
	weaponHref: (weaponId: MainWeaponId) => string;
	/** Href of the current page with the `category` search param set to the given value */
	categoryHref: (category: WeaponLandingCategory | null) => string;
	/** Extra info shown after the sub & special of each weapon */
	weaponSuffix?: (weapon: W) => JSX.Element;
	/** Sub & special weapons to pick from, each shown in a category of their own */
	subSpecial?: {
		subWeaponIds: readonly SubWeaponId[];
		specialWeaponIds: readonly SpecialWeaponId[];
		href: (weapon: SubOrSpecialWeapon) => string;
	};
	/** Nav icon of the page, shown in the header and the empty state of a search with no results */
	navItem: string;
}) {
	const { t } = useTranslation(["common", "weapons"]);
	const [rawCategory] = useSearchParam(weaponLandingSearchParams, "category");
	const [searchTerm, setSearchTerm] = createSignal("");
	let searchInput: HTMLInputElement | undefined;
	useFocusSearchOnReturn(() => searchInput);

	const categories = (): WeaponLandingCategory[] => [
		...weaponCategories.map((weaponCategory) => weaponCategory.name),
		...(props.subSpecial ? (["SUBS", "SPECIALS"] as const) : []),
	];
	const selectedCategory = () => {
		const category = rawCategory();

		return category && categories().includes(category) ? category : null;
	};

	const isSearching = () => searchTerm().trim().length > 0;
	const category = () => selectedCategory() ?? DEFAULT_CATEGORY;
	const isPickingCategory = () => !isSearching() && !selectedCategory();
	const isInCategory = () => !isSearching() && selectedCategory() !== null;

	const matchesSearch = (weapon: AnyWeapon) =>
		filterWeapon({
			weapon,
			weaponName: t(`weapons:${weapon.type}_${weapon.id}` as never),
			searchTerm: searchTerm().trim(),
		});
	const isShown = (weaponCategory: WeaponLandingCategory) =>
		isSearching() || weaponCategory === category();

	const shownWeapons = createMemo(() => {
		const weaponsById = new Map(
			props.weapons.map((weapon) => [weapon.id, weapon]),
		);

		return weaponCategories
			.filter((c) => isShown(c.name))
			.flatMap((c) => c.weaponIds)
			.filter(
				(weaponId) =>
					!isSearching() ||
					weaponIdToArrayWithAlts(weaponId).some((id) =>
						matchesSearch({ type: "MAIN", id }),
					),
			)
			.flatMap((weaponId) => weaponsById.get(weaponId) ?? []);
	});
	const shownSubSpecialFamilies = createMemo((): SubOrSpecialWeapon[][] => {
		const subSpecial = props.subSpecial;
		if (!subSpecial) return [];

		return [
			isShown("SUBS")
				? subSpecial.subWeaponIds.map((id) => ({
						type: "SUB" as const,
						id,
					}))
				: [],
			isShown("SPECIALS")
				? subSpecial.specialWeaponIds.map((id) => ({
						type: "SPECIAL" as const,
						id,
					}))
				: [],
		]
			.map((family) =>
				family.filter((weapon) => !isSearching() || matchesSearch(weapon)),
			)
			.filter((family) => family.length > 0);
	});

	const pageImage = () => (
		<CircleBackdrop>
			<Image path={navIconUrl(props.navItem)} size={36} alt="" />
		</CircleBackdrop>
	);

	return (
		<div class={styles.container} data-testid="weapon-landing">
			<Show
				when={isInCategory() ? selectedCategory() : null}
				fallback={
					<PageHeader
						image={pageImage()}
						title={props.title}
						back={<BackLink to={props.backTo} />}
					/>
				}
			>
				{(selected) => (
					<>
						<div class={styles.narrowOnly}>
							<PageHeader
								image={
									<CircleBackdrop
										class={
											selected() === "SUBS" || selected() === "SPECIALS"
												? styles.subSpecialImageBackdrop
												: undefined
										}
									>
										<CategoryImage category={selected()} size={36} />
									</CircleBackdrop>
								}
								title={<CategoryName category={selected()} />}
								subtitle={
									<>
										<Image path={navIconUrl(props.navItem)} size={16} alt="" />
										{props.title}
									</>
								}
								back={<BackLink to={props.categoryHref(null)} replace />}
							/>
						</div>
						<div class={styles.wideOnly}>
							<PageHeader
								image={pageImage()}
								title={props.title}
								back={<BackLink to={props.backTo} />}
							/>
						</div>
					</>
				)}
			</Show>
			<div
				class={[
					styles.layout,
					{
						[styles.pickingCategory]: isPickingCategory(),
						[styles.inCategory]: isInCategory(),
					},
				]}
			>
				<Input
					type="search"
					ref={(el: HTMLInputElement) => {
						searchInput = el;
					}}
					class={styles.search}
					icon={<SearchIcon />}
					value={searchTerm()}
					onChange={(e: { currentTarget: HTMLInputElement }) =>
						setSearchTerm(e.currentTarget.value)
					}
					placeholder={t("common:forms.weaponSearch.search.placeholder")}
					aria-label={t("common:forms.weaponSearch.search.placeholder")}
				/>
				<div class={styles.weapons}>
					<Show
						when={
							shownWeapons().length > 0 || shownSubSpecialFamilies().length > 0
						}
						fallback={
							<div class={styles.noResults}>
								<EmptyState navItem={props.navItem}>
									{t("common:noResults")}
								</EmptyState>
							</div>
						}
					>
						<For
							each={groupByFamily(shownWeapons())}
							keyed={(family) => family[0].id}
						>
							{(family) => (
								<div class={styles.family}>
									<For each={family()} keyed={(weapon) => weapon.id}>
										{(weapon) => (
											<WeaponRow
												weapon={weapon()}
												href={props.weaponHref(weapon().id)}
												suffix={props.weaponSuffix?.(weapon())}
											/>
										)}
									</For>
								</div>
							)}
						</For>
						<Show when={props.subSpecial}>
							{(subSpecial) => (
								<For
									each={shownSubSpecialFamilies()}
									keyed={(family) => family[0].type}
								>
									{(family) => (
										<div class={styles.family}>
											<For each={family()} keyed={(weapon) => weapon.id}>
												{(weapon) => (
													<SubSpecialRow
														weapon={weapon()}
														href={subSpecial().href(weapon())}
													/>
												)}
											</For>
										</div>
									)}
								</For>
							)}
						</Show>
					</Show>
				</div>
				<nav class={styles.categories}>
					<For each={categories()}>
						{(weaponCategory) => {
							const isActive = () =>
								!isSearching() && weaponCategory === category();

							return (
								<a
									href={props.categoryHref(weaponCategory)}
									class={[
										styles.category,
										{ [styles.categoryActive]: isActive() },
									]}
									aria-current={isActive() ? "true" : undefined}
									onClick={() => setSearchTerm("")}
								>
									<CategoryImage category={weaponCategory} size={32} />
									<span class={styles.categoryName}>
										<CategoryName category={weaponCategory} />
									</span>
								</a>
							);
						}}
					</For>
				</nav>
				<Show when={props.weaponPoolIds.length > 0}>
					<div class={styles.weaponPool}>
						<WeaponPoolBanner
							weaponIds={props.weaponPoolIds}
							weaponHref={props.weaponHref}
						/>
					</div>
				</Show>
			</div>
		</div>
	);
}

/** Returning from a weapon page on desktop lets the user search for the next weapon right away. */
function useFocusSearchOnReturn(input: () => HTMLInputElement | undefined) {
	const location = useLocation();

	createEffect(
		() => (location.state as WeaponLandingState | null)?.focusSearch,
		(focusSearch) => {
			if (!focusSearch || !window.matchMedia(DESKTOP_LAYOUT_QUERY).matches) {
				return;
			}

			return whenAttached(input, () => input()?.focus());
		},
	);
}

function WeaponRow(props: {
	weapon: WeaponLandingWeapon;
	href: string;
	suffix: JSX.Element;
}) {
	const { t } = useTranslation(["weapons"]);

	return (
		<a
			href={props.href}
			class={styles.weapon}
			data-testid={`weapon-${props.weapon.id}-link`}
		>
			<CircleBackdrop class={styles.weaponImageBackdrop}>
				<OutlinedImage
					path={mainWeaponImageUrl(props.weapon.id)}
					size={46}
					alt=""
				/>
			</CircleBackdrop>
			<span class={styles.weaponInfo}>
				<span>{t(`weapons:MAIN_${props.weapon.id}`)}</span>
				<span class={styles.weaponDetails}>
					<SubWeaponImage subWeaponId={props.weapon.subWeaponId} size={20} />
					<SpecialWeaponImage
						specialWeaponId={props.weapon.specialWeaponId}
						size={20}
					/>
					<Show when={props.suffix}>
						{(suffix) => <span class={styles.suffix}>{suffix()}</span>}
					</Show>
				</span>
			</span>
		</a>
	);
}

function SubSpecialRow(props: { weapon: SubOrSpecialWeapon; href: string }) {
	const { t } = useTranslation(["weapons"]);

	return (
		<a
			href={props.href}
			class={styles.weapon}
			data-testid={`weapon-${props.weapon.type}_${props.weapon.id}-link`}
		>
			<CircleBackdrop
				class={clsx(styles.weaponImageBackdrop, styles.subSpecialImageBackdrop)}
			>
				{props.weapon.type === "SUB" ? (
					<SubWeaponImage
						subWeaponId={props.weapon.id as SubWeaponId}
						size={46}
					/>
				) : (
					<SpecialWeaponImage
						specialWeaponId={props.weapon.id as SpecialWeaponId}
						size={46}
					/>
				)}
			</CircleBackdrop>
			<span class={styles.weaponInfo}>
				{t(`weapons:${props.weapon.type}_${props.weapon.id}` as never)}
			</span>
		</a>
	);
}

function CategoryImage(props: {
	category: WeaponLandingCategory;
	size: number;
}) {
	return (
		<>
			{props.category === "SUBS" ? (
				<SubWeaponImage subWeaponId={SPLAT_BOMB_ID} size={props.size} alt="" />
			) : props.category === "SPECIALS" ? (
				<SpecialWeaponImage
					specialWeaponId={TRIZOOKA_ID}
					size={props.size}
					alt=""
				/>
			) : (
				<OutlinedImage
					path={weaponCategoryUrl(props.category)}
					size={props.size}
					alt=""
				/>
			)}
		</>
	);
}

function CategoryName(props: { category: WeaponLandingCategory }) {
	const { t } = useTranslation(["common"]);

	return (
		<>
			{props.category === "SUBS"
				? t("common:weapon.category.subs")
				: props.category === "SPECIALS"
					? t("common:weapon.category.specials")
					: t(`common:weapon.category.${props.category}`)}
		</>
	);
}

function groupByFamily<W extends WeaponLandingWeapon>(weapons: W[]) {
	const families: W[][] = [];

	for (const weapon of weapons) {
		const previousFamily = families.at(-1);
		if (
			previousFamily &&
			weaponIdToBaseWeaponId(previousFamily[0].id) ===
				weaponIdToBaseWeaponId(weapon.id)
		) {
			previousFamily.push(weapon);
		} else {
			families.push([weapon]);
		}
	}

	return families;
}
