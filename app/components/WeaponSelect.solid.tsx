// twin-of: WeaponSelect.tsx@055eb3ac8429
import type { TFunction } from "i18next";
import { createMemo, createSignal, For, omit } from "solid-js";
import {
	createProgressiveOptions,
	firstScreenGroups,
	type OptionsStage,
} from "~/components/elements/progressive-options";
import {
	type SelectFieldAriaProps,
	type SelectKey,
	SendouSelect,
	SendouSelectItem,
	SendouSelectItemSection,
} from "~/components/elements/Select";
import { Image, WeaponImage } from "~/components/Image";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { filterWeapon } from "~/modules/in-game-lists/utils";
import {
	mainWeaponIds,
	weaponCategories,
} from "~/modules/in-game-lists/weapon-ids";
import { weaponCategoryUrl } from "~/utils/urls";

import styles from "./WeaponSelect.module.css";

interface WeaponSelectProps<Clearable extends boolean | undefined = undefined>
	extends SelectFieldAriaProps {
	/** Id of the trigger button, for an outside `<label for>`. */
	id?: string;
	label?: string;
	value?: MainWeaponId | null;
	initialValue?: MainWeaponId;
	onChange?: (
		weaponId: MainWeaponId | (Clearable extends true ? null : never),
	) => void;
	clearable?: Clearable;
	disabledWeaponIds?: Array<MainWeaponId>;
	testId?: string;
	isRequired?: boolean;
	/** Shown while the search input is empty, e.g. previous selections */
	quickSelectWeaponsIds?: Array<MainWeaponId>;
	isDisabled?: boolean;
	placeholder?: string;
}

type WeaponCategoryItem = ReturnType<typeof buildAllWeaponCategories>[number];

/**
 * A searchable select of the main weapons, grouped by category. The options are created when the select
 * first opens: until then only the selected one is, which is all a closed select shows.
 */
export function WeaponSelect<Clearable extends boolean | undefined = undefined>(
	props: WeaponSelectProps<Clearable>,
) {
	const { t } = useTranslation(["common"]);
	const triggerProps = omit(
		props as WeaponSelectProps<Clearable>,
		"label",
		"value",
		"initialValue",
		"onChange",
		"disabledWeaponIds",
		"clearable",
		"testId",
		"isRequired",
		"quickSelectWeaponsIds",
		"isDisabled",
		"placeholder",
	);
	const isControlled = () => props.value !== undefined;
	const [lastUncontrolledKey, setLastUncontrolledKey] = createSeededSignal<
		string | null
	>(() => keyify(props.initialValue) ?? null);
	const selectedKey = () =>
		isControlled() ? (keyify(props.value) ?? null) : lastUncontrolledKey();
	const options = createProgressiveOptions();
	const [filterValue, setFilterValue] = createSignal("");
	const items = useWeaponItems({
		quickSelectWeaponsIds: () => props.quickSelectWeaponsIds,
		selectedKey,
		filterValue,
		stage: options.stage,
	});
	const filter = useWeaponFilter();
	const disabledWeaponIds = createMemo(
		() => new Set(props.disabledWeaponIds ?? []),
	);

	const handleOnChange = (key: SelectKey | null) => {
		if (!isControlled()) {
			setLastUncontrolledKey(key === null ? null : String(key));
		}
		if (key === null) {
			props.onChange?.(null as never);
			return;
		}
		const [, id] = (key as string).split("_");

		props.onChange?.(Number(id) as MainWeaponId);
	};

	return (
		<SendouSelect
			aria-label={
				!props.label && !props["aria-labelledby"]
					? t("common:forms.weaponSearch.placeholder")
					: undefined
			}
			{...triggerProps}
			isDisabled={props.isDisabled}
			items={items()}
			label={props.label}
			labelRequired={props.isRequired}
			placeholder={
				props.placeholder ?? t("common:forms.weaponSearch.placeholder")
			}
			search={{
				placeholder: t("common:forms.weaponSearch.search.placeholder"),
			}}
			searchInputValue={filterValue()}
			onSearchInputChange={setFilterValue}
			selectedKey={isControlled() ? keyify(props.value) : undefined}
			defaultSelectedKey={
				isControlled() ? undefined : (keyify(props.initialValue) as SelectKey)
			}
			onSelectionChange={handleOnChange}
			onOpenChange={options.onOpenChange}
			clearable={props.clearable}
			data-testid={props.testId ?? "weapon-select"}
			isRequired={props.isRequired}
			filter={filter}
		>
			{(category: WeaponCategoryItem) => (
				<SendouSelectItemSection
					heading={category.name}
					headingImg={
						category.key === "quick-select" ? undefined : (
							<Image
								path={weaponCategoryUrl(
									category.name as (typeof weaponCategories)[number]["name"],
								)}
								size={28}
								alt=""
							/>
						)
					}
					class={category.idx === 0 ? "pt-0-5" : undefined}
				>
					<For each={category.items} keyed={(item) => item.weapon.anyWeaponId}>
						{(item) => (
							<SendouSelectItem
								id={item().weapon.anyWeaponId}
								textValue={item().name}
								class={styles.option}
								isDisabled={disabledWeaponIds().has(item().weapon.id)}
							>
								<div class={styles.item}>
									<WeaponImage
										weaponSplId={item().weapon.id}
										variant="build"
										size={24}
										class={styles.weaponImg}
										title=""
									/>
									<span
										class={[styles.weaponLabel, "truncate"]}
										data-testid={`weapon-select-option-${item().name}`}
									>
										{item().name}
									</span>
								</div>
							</SendouSelectItem>
						)}
					</For>
				</SendouSelectItemSection>
			)}
		</SendouSelect>
	);
}

const weaponNameToWeaponMapCache = new Map<
	string,
	Map<string, { id: MainWeaponId; type: "MAIN" }>
>();

function useWeaponFilter() {
	const { t, i18n } = useTranslation(["weapons"]);

	const weaponNameToWeaponMap = () => {
		const cached = weaponNameToWeaponMapCache.get(i18n.language);
		if (cached) return cached;

		const map = buildWeaponNameToWeaponMap(t as TFunction<["weapons"]>);
		if (i18n.hasLoadedNamespace("weapons")) {
			weaponNameToWeaponMapCache.set(i18n.language, map);
		}
		return map;
	};

	return (value: string, searchValue: string) => {
		const weapon = weaponNameToWeaponMap().get(value);
		if (!weapon) return false;

		return filterWeapon({
			weapon,
			weaponName: value,
			searchTerm: searchValue,
		});
	};
}

function buildWeaponNameToWeaponMap(t: TFunction<["weapons"]>) {
	const map = new Map<string, { id: MainWeaponId; type: "MAIN" }>();

	for (const id of mainWeaponIds) {
		map.set(t(`weapons:MAIN_${id}`), { id, type: "MAIN" });
	}

	return map;
}

function useWeaponItems(args: {
	quickSelectWeaponsIds: () => Array<MainWeaponId> | undefined;
	selectedKey: () => string | null | undefined;
	filterValue: () => string;
	stage: () => OptionsStage;
}) {
	const { t } = useTranslation(["common"]);
	const allCategories = useAllWeaponCategories();

	return createMemo(() => {
		const categories = allCategories();
		const quickSelectWeaponsIds = args.quickSelectWeaponsIds();
		const showQuickSelectWeapons =
			args.filterValue() === "" && quickSelectWeaponsIds?.length;

		if (showQuickSelectWeapons) {
			const weaponIdsToInclude = new Set(quickSelectWeaponsIds);
			// the selected weapon stays in the list so the trigger can show it
			const selectedKey = args.selectedKey();
			if (selectedKey?.startsWith("MAIN_")) {
				weaponIdsToInclude.add(
					Number(selectedKey.slice("MAIN_".length)) as MainWeaponId,
				);
			}

			return [
				{
					idx: 0,
					key: "quick-select",
					name: t("common:forms.weaponSearch.quickSelect"),
					items: categories
						.flatMap((c) => c.items)
						.filter((item) => weaponIdsToInclude.has(item.weapon.id))
						.sort(
							(a, b) =>
								quickSelectWeaponsIds.indexOf(a.weapon.id) -
								quickSelectWeaponsIds.indexOf(b.weapon.id),
						),
				},
			];
		}

		const selectedKey = args.selectedKey();
		if (args.stage() === "all") return categories;
		if (args.stage() === "first-screen") {
			return firstScreenGroups(categories, (category) =>
				category.items.some((item) => item.weapon.anyWeaponId === selectedKey),
			);
		}
		return onlySelected(categories, selectedKey);
	});
}

/** The category of the selected weapon with only it in, what a closed select renders. */
function onlySelected(
	categories: WeaponCategoryItem[],
	selectedKey: string | null | undefined,
) {
	if (!selectedKey) return [];

	for (const category of categories) {
		const item = category.items.find(
			(candidate) => candidate.weapon.anyWeaponId === selectedKey,
		);
		if (item) return [{ ...category, items: [item] }];
	}

	return [];
}

const allWeaponCategoriesCache = new Map<
	string,
	ReturnType<typeof buildAllWeaponCategories>
>();

function useAllWeaponCategories() {
	const { t, i18n } = useTranslation(["weapons"]);

	return () => {
		const cached = allWeaponCategoriesCache.get(i18n.language);
		if (cached) return cached;

		const categories = buildAllWeaponCategories(t as TFunction<["weapons"]>);
		if (i18n.hasLoadedNamespace("weapons")) {
			allWeaponCategoriesCache.set(i18n.language, categories);
		}
		return categories;
	};
}

function buildAllWeaponCategories(t: TFunction<["weapons"]>) {
	return weaponCategories.map((category, idx) => ({
		name: category.name as (typeof weaponCategories)[number]["name"] | string,
		key: category.name as string,
		idx,
		items: category.weaponIds.map((id) => ({
			name: t(`weapons:MAIN_${id}`),
			weapon: {
				anyWeaponId: `MAIN_${id}`,
				id,
				type: "MAIN" as const,
			},
		})),
	}));
}

function keyify(value?: MainWeaponId | null) {
	if (typeof value === "number") return `MAIN_${value}`;

	return value;
}
