import type { JSX } from "@solidjs/web";
import { createUniqueId, For, Show } from "solid-js";
import {
	AbilityPalette,
	AbilityPaletteButton,
} from "~/components/AbilityPalette";
import { SendouButton } from "~/components/elements/Button";
import {
	FilterLayout,
	type FilterLayoutFilter,
} from "~/components/filter-layout/FilterLayout";
import { Image } from "~/components/Image";
import {
	Calendar,
	FlaskConical,
	Map as MapIcon,
	RotateCcw,
	X,
} from "~/components/icons/lucide";
import { Pagination } from "~/components/Pagination";
import { possibleApValues } from "~/features/build-analyzer/analyzer-constants";
import { isStackableAbility } from "~/features/build-analyzer/core/ability-points";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { abilities } from "~/modules/in-game-lists/abilities";
import { modesShort, rankedModesShort } from "~/modules/in-game-lists/modes";
import type {
	Ability as AbilityType,
	ModeShort,
} from "~/modules/in-game-lists/types";
import { abilityImageUrl, modeImageUrl } from "~/utils/urls";
import { MAX_BUILD_FILTERS, RECENT_PATCHES } from "../builds-constants";
import type { AbilityFilter } from "../builds-types";
import styles from "./BuildFilters.module.css";

const FILTER_AP_VALUES = possibleApValues().filter((ap) => ap > 0);
const DEFAULT_FILTER_AP = 10;

interface BuildFilterValues {
	abilities: AbilityFilter[];
	mode: ModeShort | null;
	date: string | null;
}

/** Props of `<Pagination />`. */
interface BuildFiltersPagination {
	currentPage: number;
	pagesCount: number;
	nextPage: () => void;
	previousPage: () => void;
	setPage: (page: number) => void;
}

/** Build filters (mode, abilities & date, plus any `leadingFilters`) around the build results. */
export function BuildFiltersLayout(props: {
	values: BuildFilterValues;
	onChange: (newValues: Partial<BuildFilterValues>) => void;
	/** Resets every filter, including `leadingFilters`. */
	onClearAll: () => void;
	leadingFilters?: FilterLayoutFilter[];
	/** How many builds match the active filters, null if unknown. */
	filteredBuildsCount: number | null;
	/** Shown below the results when there is more than one page. */
	pagination: BuildFiltersPagination;
	children: JSX.Element;
}) {
	const { t } = useTranslation(["builds", "game-misc"]);

	// icons are getters so each panel rendering a filter gets its own element
	const modeFilter: FilterLayoutFilter = {
		key: "mode",
		get name() {
			return t("builds:filters.mode");
		},
		get icon() {
			return <MapIcon />;
		},
		get formattedValue() {
			const mode = props.values.mode;
			return mode !== null ? t(`game-misc:MODE_LONG_${mode}`) : null;
		},
		testId: "mode-filter",
		content: () => (
			<ModeFilter
				mode={props.values.mode}
				onChange={(newMode) => props.onChange({ mode: newMode })}
			/>
		),
	};

	const abilitiesFilter: FilterLayoutFilter = {
		key: "abilities",
		get name() {
			return t("builds:filters.abilities");
		},
		get icon() {
			return <FlaskConical />;
		},
		get formattedValue() {
			const abilityFilters = props.values.abilities;
			return abilityFilters.length > 0
				? `${abilityFilters.length} / ${MAX_BUILD_FILTERS}`
				: null;
		},
		get activeLabels() {
			return props.values.abilities.map((filter) =>
				abilityFilterLabel(filter, t(`game-misc:ABILITY_${filter.ability}`)),
			);
		},
		testId: "ability-filter",
		content: () => (
			<AbilitiesFilter
				filters={props.values.abilities}
				onChange={(newFilters) => props.onChange({ abilities: newFilters })}
			/>
		),
	};

	const dateFilter: FilterLayoutFilter = {
		key: "date",
		get name() {
			return t("builds:filters.updatedSince");
		},
		get icon() {
			return <Calendar />;
		},
		get formattedValue() {
			const date = props.values.date;
			return date !== null ? formatFilterDate(date) : null;
		},
		get activeLabels() {
			const date = props.values.date;
			return date !== null
				? [`${t("builds:filters.date.since")} ${formatFilterDate(date)}`]
				: [];
		},
		testId: "date-filter",
		content: () => (
			<BuildDateFilter
				date={props.values.date}
				onChange={(newDate) => props.onChange({ date: newDate })}
			/>
		),
	};

	return (
		<FilterLayout
			filters={[
				...(props.leadingFilters ?? []),
				modeFilter,
				abilitiesFilter,
				dateFilter,
			]}
			onClearAll={props.onClearAll}
			showResultsText={t("builds:filters.showBuilds")}
			filteredResultsText={
				props.filteredBuildsCount
					? t("builds:weaponBuildCount", { count: props.filteredBuildsCount })
					: undefined
			}
		>
			{props.children}
			<Show when={props.pagination.pagesCount > 1}>
				<Pagination
					currentPage={props.pagination.currentPage}
					pagesCount={props.pagination.pagesCount}
					nextPage={props.pagination.nextPage}
					previousPage={props.pagination.previousPage}
					setPage={props.pagination.setPage}
				/>
			</Show>
		</FilterLayout>
	);
}

/** For the empty state of filtered results, so the filters can be reset without opening them. */
export function ClearFiltersButton(props: { onClick: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouButton
			variant="outlined"
			size="small"
			icon={<RotateCcw />}
			onClick={() => props.onClick()}
			data-testid="empty-state-clear-filters"
		>
			{t("common:filterLayout.clearFilters")}
		</SendouButton>
	);
}

function ModeFilter(props: {
	mode: ModeShort | null;
	onChange: (mode: ModeShort | null) => void;
}) {
	const { t } = useTranslation(["builds", "game-misc"]);
	const name = createUniqueId();

	return (
		<div
			class={styles.modeOptions}
			role="radiogroup"
			aria-label={t("builds:filters.mode")}
		>
			<BuildFilterRadioOption
				name={name}
				checked={props.mode === null}
				onChange={() => props.onChange(null)}
				icon={<AnyModeIcon />}
			>
				{t("builds:filters.mode.any")}
			</BuildFilterRadioOption>
			{modesShort.map((option) => (
				<BuildFilterRadioOption
					name={name}
					checked={props.mode === option}
					onChange={() => props.onChange(option)}
					icon={<Image path={modeImageUrl(option)} size={20} alt="" />}
				>
					{t(`game-misc:MODE_LONG_${option}`)}
				</BuildFilterRadioOption>
			))}
		</div>
	);
}

function AnyModeIcon() {
	return (
		<div class={styles.anyModeIcon}>
			{rankedModesShort.map((mode) => (
				<Image path={modeImageUrl(mode)} size={10} alt="" />
			))}
		</div>
	);
}

function AbilitiesFilter(props: {
	filters: AbilityFilter[];
	onChange: (filters: AbilityFilter[]) => void;
}) {
	const isFull = () => props.filters.length >= MAX_BUILD_FILTERS;
	// a gear piece has only one main slot
	const mainOnlyTypeTakenBy = (ability: AbilityType) =>
		props.filters.some(
			(filter) =>
				filter.type === "HAS" &&
				filter.ability !== ability &&
				!isStackableAbility(ability) &&
				abilityType(filter.ability) === abilityType(ability),
		);
	const isSelected = (ability: AbilityType) =>
		props.filters.some((filter) => filter.ability === ability);

	const toggleAbility = (ability: AbilityType) =>
		props.onChange(
			isSelected(ability)
				? props.filters.filter((filter) => filter.ability !== ability)
				: [...props.filters, { type: "HAS", ability }],
		);

	return (
		<div class={styles.abilitiesFilter}>
			<AbilityPalette
				renderAbility={(ability) => (
					<AbilityPaletteButton
						ability={ability}
						aria-pressed={isSelected(ability) ? "true" : "false"}
						aria-disabled={
							!isSelected(ability) && (isFull() || mainOnlyTypeTakenBy(ability))
								? "true"
								: undefined
						}
						onClick={() => toggleAbility(ability)}
					/>
				)}
			/>
			<Show when={props.filters.length > 0}>
				<ul class={styles.abilityFilterRows}>
					<For each={props.filters} keyed={(filter) => filter.ability}>
						{(filter) => (
							<AbilityFilterRow
								filter={filter()}
								isHasDisabled={mainOnlyTypeTakenBy(filter().ability)}
								onChange={(newFilter) =>
									props.onChange(
										props.filters.map((existing) =>
											existing.ability === filter().ability
												? newFilter
												: existing,
										),
									)
								}
								onRemove={() => toggleAbility(filter().ability)}
							/>
						)}
					</For>
				</ul>
			</Show>
		</div>
	);
}

function AbilityFilterRow(props: {
	filter: AbilityFilter;
	isHasDisabled: boolean;
	onChange: (filter: AbilityFilter) => void;
	onRemove: () => void;
}) {
	const { t } = useTranslation(["builds", "analyzer", "game-misc"]);
	const abilityName = () => t(`game-misc:ABILITY_${props.filter.ability}`);
	const apFilter = () =>
		props.filter.type === "AT_LEAST" || props.filter.type === "AT_MOST"
			? props.filter
			: null;

	const changeType = (type: AbilityFilter["type"]) =>
		props.onChange(
			type === "AT_LEAST" || type === "AT_MOST"
				? {
						type,
						ability: props.filter.ability,
						ap: "ap" in props.filter ? props.filter.ap : DEFAULT_FILTER_AP,
					}
				: { type, ability: props.filter.ability },
		);

	return (
		<li class={styles.abilityFilterRow} data-testid="ability-filter-row">
			<Image alt="" path={abilityImageUrl(props.filter.ability)} size={24} />
			<span class={styles.abilityFilterName}>{abilityName()}</span>
			<SendouButton
				icon={<X />}
				size="miniscule"
				variant="minimal-destructive"
				onClick={() => props.onRemove()}
				aria-label={`Remove ${abilityName()} filter`}
			/>
			<div class={styles.abilityFilterCondition}>
				<select
					onChange={(e) =>
						changeType(e.currentTarget.value as AbilityFilter["type"])
					}
					aria-label={`${abilityName()} condition`}
					data-testid="ability-filter-type-select"
				>
					<option
						value="HAS"
						disabled={props.isHasDisabled}
						selected={props.filter.type === "HAS"}
					>
						{t("builds:filters.has")}
					</option>
					<option value="HAS_NOT" selected={props.filter.type === "HAS_NOT"}>
						{t("builds:filters.does.not.have")}
					</option>
					<Show when={isStackableAbility(props.filter.ability)}>
						<option
							value="AT_LEAST"
							selected={props.filter.type === "AT_LEAST"}
						>
							{t("builds:filters.atLeast")}
						</option>
						<option value="AT_MOST" selected={props.filter.type === "AT_MOST"}>
							{t("builds:filters.atMost")}
						</option>
					</Show>
				</select>
				<Show when={apFilter()}>
					{(filter) => (
						<>
							<select
								class={styles.abilityFilterApSelect}
								onChange={(e) =>
									props.onChange({
										...filter(),
										ap: Number(e.currentTarget.value),
									})
								}
								aria-label={`${abilityName()} ability points`}
								data-testid="ability-filter-ap-select"
							>
								{FILTER_AP_VALUES.map((ap) => (
									<option value={ap} selected={filter().ap === ap}>
										{ap}
									</option>
								))}
							</select>
							<span class="text-xs">{t("analyzer:abilityPoints.short")}</span>
						</>
					)}
				</Show>
			</div>
		</li>
	);
}

/** Radio list of the recent patches to filter builds updated since one, null for any time. */
export function BuildDateFilter(props: {
	date: string | null;
	onChange: (date: string | null) => void;
}) {
	const { t } = useTranslation(["builds"]);
	const name = createUniqueId();
	const { formatter } = useDateTimeFormat({
		day: "numeric",
		month: "numeric",
		year: "numeric",
		timeZone: "UTC",
	});

	return (
		<BuildFilterRadioGroup label={t("builds:filters.updatedSince")}>
			<BuildFilterRadioOption
				name={name}
				checked={props.date === null}
				onChange={() => props.onChange(null)}
			>
				{t("builds:filters.date.anyTime")}
			</BuildFilterRadioOption>
			{RECENT_PATCHES.map((patch) => (
				<BuildFilterRadioOption
					name={name}
					checked={props.date === patch.date}
					onChange={() => props.onChange(patch.date)}
					sub={formatter().format(new Date(patch.date))}
				>
					{t("builds:filters.date.patch", { patch: patch.patch })}
				</BuildFilterRadioOption>
			))}
		</BuildFilterRadioGroup>
	);
}

/** Vertical list of `BuildFilterRadioOption`s. */
export function BuildFilterRadioGroup(props: {
	label: string;
	children: JSX.Element;
}) {
	return (
		<div class={styles.optionList} role="radiogroup" aria-label={props.label}>
			{props.children}
		</div>
	);
}

/** Radio styled like the other build filter options. */
export function BuildFilterRadioOption(props: {
	name: string;
	checked: boolean;
	onChange: () => void;
	icon?: JSX.Element;
	sub?: string;
	children: JSX.Element;
}) {
	return (
		<label class={[styles.option, { [styles.optionChecked]: props.checked }]}>
			<input
				type="radio"
				// Firefox would restore every option unchecked after a reload
				autocomplete="off"
				name={props.name}
				checked={props.checked}
				onChange={() => props.onChange()}
			/>
			{props.icon}
			<span>{props.children}</span>
			{props.sub ? <span class={styles.optionSub}>{props.sub}</span> : null}
		</label>
	);
}

function formatFilterDate(date: string) {
	return RECENT_PATCHES.find((patch) => patch.date === date)?.patch ?? date;
}

function abilityFilterLabel(filter: AbilityFilter, abilityName: string) {
	switch (filter.type) {
		case "HAS":
			return abilityName;
		case "HAS_NOT":
			return `✗ ${abilityName}`;
		case "AT_LEAST":
			return `${abilityName} ≥ ${filter.ap}`;
		case "AT_MOST":
			return `${abilityName} ≤ ${filter.ap}`;
	}
}

function abilityType(ability: AbilityType) {
	return abilities.find((a) => a.name === ability)!.type;
}
