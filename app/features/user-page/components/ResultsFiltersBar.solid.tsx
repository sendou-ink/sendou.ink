// twin-of: ResultsFiltersBar.tsx@80a70714fe40
import { createSignal } from "solid-js";
import {
	type SelectKey,
	SendouSelect,
	SendouSelectItem,
} from "~/components/elements/Select";
import { SendouSwitch } from "~/components/elements/Switch";
import { UserSearch } from "~/components/elements/UserSearch";
import type { FilterBarPill } from "~/components/filter-bar/FilterBar";
import { FilterBar } from "~/components/filter-bar/FilterBar";
import {
	BEST_TIER_NUMBER,
	TIER_NUMBERS,
	type TournamentTierNumber,
	tierNumberToName,
	WORST_TIER_NUMBER,
} from "~/features/tournament/core/tiering";
import { RadioGroupFormField } from "~/form/fields/InputGroupFormField";
import { useLoaderData } from "~/glue/matches";
import { useDebounce } from "~/hooks/useDebounce";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import type { UserResultsLoaderData } from "../loaders/u.$identifier.results.server";
import {
	RESULT_PLACEMENT_FILTERS,
	RESULT_SOURCES,
	RESULTS_FIRST_YEAR,
	type ResultPlacementFilter,
} from "../user-page-constants";
import { userResultsSearchParams } from "../user-page-search-params";

const DEFAULT_FILTERS = {
	highlightsOnly: true,
	tournament: null,
	team: null,
	mate: null,
	minTier: BEST_TIER_NUMBER,
	maxTier: WORST_TIER_NUMBER,
	maxPlacement: null,
	fromYear: null,
	toYear: null,
	source: "ALL",
	minParticipantCount: 0,
} as const;

export function ResultsFiltersBar() {
	const { t } = useTranslation("user");
	const data = useLoaderData<UserResultsLoaderData>();
	const [filters, setFilters] = useSearchParamsTyped(userResultsSearchParams);

	const tierFormatted = () => {
		if (
			filters().minTier === DEFAULT_FILTERS.minTier &&
			filters().maxTier === DEFAULT_FILTERS.maxTier
		) {
			return null;
		}

		const bestTier = tierNumberToName(filters().minTier);
		const worstTier = tierNumberToName(filters().maxTier);

		return bestTier === worstTier ? bestTier : `${bestTier}–${worstTier}`;
	};

	const placementName = (maxPlacement: number) =>
		maxPlacement === 1
			? t("results.filter.placement.first")
			: t("results.filter.placement.top", { count: maxPlacement });

	const yearsFormatted = () => {
		if (!filters().fromYear && !filters().toYear) return null;
		if (filters().fromYear === filters().toYear) {
			return String(filters().fromYear);
		}

		return `${filters().fromYear ?? ""}–${filters().toYear ?? ""}`;
	};

	// the pills are kept stable, their changing values read through getters
	const highlightsPill: FilterBarPill = {
		key: "highlights",
		get name() {
			return t("results.highlights");
		},
		get formattedValue() {
			return filters().highlightsOnly ? t("results.filter.only") : null;
		},
		onRemove: () => setFilters({ highlightsOnly: false }),
		onAdd: () => setFilters({ highlightsOnly: true }),
		usableLoggedOut: true,
		testId: "highlights-filter",
		get popover() {
			return (
				<SendouSwitch
					isSelected={filters().highlightsOnly}
					onChange={(highlightsOnly) => setFilters({ highlightsOnly })}
				>
					{t("results.filter.highlightsOnly")}
				</SendouSwitch>
			);
		},
	};

	const otherPills: FilterBarPill[] = [
		{
			key: "tournament",
			get name() {
				return t("results.filter.tournament");
			},
			get formattedValue() {
				return filters().tournament;
			},
			onRemove: () => setFilters({ tournament: null }),
			testId: "tournament-filter",
			get popover() {
				return (
					<DebouncedNameFilter
						label={t("results.filter.tournament")}
						value={filters().tournament}
						onChange={(tournament) => setFilters({ tournament })}
					/>
				);
			},
		},
		{
			key: "mate",
			get name() {
				return t("results.filter.mate");
			},
			get formattedValue() {
				return filters().mate ? (data.mateUsername ?? "?") : null;
			},
			onRemove: () => setFilters({ mate: null }),
			testId: "mate-filter",
			get popover() {
				return (
					<UserSearch
						label={t("results.filter.mate")}
						initialUserId={filters().mate ?? undefined}
						onChange={(user) => setFilters({ mate: user?.id ?? null })}
					/>
				);
			},
		},
		{
			key: "team",
			get name() {
				return t("results.filter.team");
			},
			get formattedValue() {
				return filters().team;
			},
			onRemove: () => setFilters({ team: null }),
			testId: "team-filter",
			get popover() {
				return (
					<DebouncedNameFilter
						label={t("results.filter.team")}
						value={filters().team}
						onChange={(team) => setFilters({ team })}
					/>
				);
			},
		},
		{
			key: "tier",
			get name() {
				return t("results.filter.tier");
			},
			get formattedValue() {
				return tierFormatted();
			},
			onRemove: () =>
				setFilters({
					minTier: DEFAULT_FILTERS.minTier,
					maxTier: DEFAULT_FILTERS.maxTier,
				}),
			testId: "tier-filter",
			get popover() {
				return (
					<div class="stack md">
						<SendouSelect
							label={t("results.filter.tier.min")}
							items={TIER_NUMBERS.map((tier) => ({ id: tier }))}
							selectedKey={filters().minTier}
							onSelectionChange={(key) => {
								const minTier = toTierNumber(key);
								setFilters({
									minTier,
									maxTier: Math.max(
										minTier,
										filters().maxTier,
									) as TournamentTierNumber,
								});
							}}
						>
							{(item) => (
								<SendouSelectItem id={item.id}>
									{tierNumberToName(item.id)}
								</SendouSelectItem>
							)}
						</SendouSelect>
						<SendouSelect
							label={t("results.filter.tier.max")}
							items={TIER_NUMBERS.map((tier) => ({ id: tier }))}
							selectedKey={filters().maxTier}
							onSelectionChange={(key) => {
								const maxTier = toTierNumber(key);
								setFilters({
									maxTier,
									minTier: Math.min(
										maxTier,
										filters().minTier,
									) as TournamentTierNumber,
								});
							}}
						>
							{(item) => (
								<SendouSelectItem id={item.id}>
									{tierNumberToName(item.id)}
								</SendouSelectItem>
							)}
						</SendouSelect>
					</div>
				);
			},
		},
		{
			key: "placement",
			get name() {
				return t("results.filter.placement");
			},
			get formattedValue() {
				const maxPlacement = filters().maxPlacement;
				return maxPlacement ? placementName(maxPlacement) : null;
			},
			onRemove: () => setFilters({ maxPlacement: null }),
			testId: "placement-filter",
			get popover() {
				return (
					<SendouSelect
						label={t("results.filter.placement")}
						items={RESULT_PLACEMENT_FILTERS.map((placement) => ({
							id: placement,
						}))}
						selectedKey={filters().maxPlacement}
						clearable
						onSelectionChange={(key) =>
							setFilters({
								maxPlacement:
									key === null ? null : (Number(key) as ResultPlacementFilter),
							})
						}
					>
						{(item) => (
							<SendouSelectItem id={item.id}>
								{placementName(item.id)}
							</SendouSelectItem>
						)}
					</SendouSelect>
				);
			},
		},
		{
			key: "years",
			get name() {
				return t("results.filter.years");
			},
			get formattedValue() {
				return yearsFormatted();
			},
			onRemove: () => setFilters({ fromYear: null, toYear: null }),
			testId: "years-filter",
			get popover() {
				return (
					<div class="stack md">
						<YearSelect
							label={t("results.filter.years.from")}
							value={filters().fromYear}
							onChange={(fromYear) =>
								setFilters({
									fromYear,
									toYear:
										fromYear && filters().toYear
											? Math.max(fromYear, filters().toYear!)
											: filters().toYear,
								})
							}
						/>
						<YearSelect
							label={t("results.filter.years.to")}
							value={filters().toYear}
							onChange={(toYear) =>
								setFilters({
									toYear,
									fromYear:
										toYear && filters().fromYear
											? Math.min(toYear, filters().fromYear!)
											: filters().fromYear,
								})
							}
						/>
					</div>
				);
			},
		},
		{
			key: "source",
			get name() {
				return t("results.filter.source");
			},
			get formattedValue() {
				return filters().source === DEFAULT_FILTERS.source
					? null
					: t(`results.filter.source.${filters().source}`);
			},
			onRemove: () => setFilters({ source: DEFAULT_FILTERS.source }),
			testId: "source-filter",
			get popover() {
				return (
					<RadioGroupFormField
						name="source"
						label={t("results.filter.source")}
						items={RESULT_SOURCES.map((source) => ({
							label: t(`results.filter.source.${source}`),
							value: source,
						}))}
						value={filters().source}
						onChange={(source) => setFilters({ source })}
						onBlur={() => {}}
					/>
				);
			},
		},
		{
			key: "size",
			get name() {
				return t("results.filter.size");
			},
			get formattedValue() {
				return filters().minParticipantCount > 0
					? `${filters().minParticipantCount}+`
					: null;
			},
			onRemove: () => setFilters({ minParticipantCount: 0 }),
			testId: "size-filter",
			get popover() {
				return (
					<label class="stack xs mb-0">
						{t("results.filter.size.min")}
						<input
							class="w-full"
							type="number"
							min={0}
							value={
								filters().minParticipantCount > 0
									? filters().minParticipantCount
									: ""
							}
							onInput={(e) =>
								setFilters({
									minParticipantCount: Math.max(
										0,
										Number(e.currentTarget.value) || 0,
									),
								})
							}
						/>
					</label>
				);
			},
		},
	];

	const pills = () =>
		data.hasHighlightedResults ? [highlightsPill, ...otherPills] : otherPills;

	return (
		<FilterBar
			pills={pills()}
			onReset={
				isDefaultFilters(filters())
					? undefined
					: () => setFilters(DEFAULT_FILTERS)
			}
		/>
	);
}

function DebouncedNameFilter(props: {
	label: string;
	value: string | null;
	onChange: (value: string | null) => void;
}) {
	// seeded once: a later value is the draft's own trimmed write, re-seeding would drop typed spaces
	const [draft, setDraft] = createSignal<string>(
		(previous) => previous ?? props.value ?? "",
	);

	useDebounce(
		() => {
			if ((props.value ?? "") === draft().trim()) return;
			props.onChange(draft().trim() || null);
		},
		300,
		() => draft(),
	);

	return (
		<label class="stack xs mb-0">
			{props.label}
			<input
				class="w-full"
				value={draft()}
				maxlength={100}
				onInput={(e) => setDraft(e.currentTarget.value)}
			/>
		</label>
	);
}

function YearSelect(props: {
	label: string;
	value: number | null;
	onChange: (value: number | null) => void;
}) {
	return (
		<SendouSelect
			label={props.label}
			items={selectableYears().map((year) => ({ id: year }))}
			selectedKey={props.value}
			clearable
			onSelectionChange={(key) =>
				props.onChange(key === null ? null : Number(key))
			}
		>
			{(item) => <SendouSelectItem id={item.id}>{item.id}</SendouSelectItem>}
		</SendouSelect>
	);
}

const selectableYears = () => {
	const currentYear = new Date().getFullYear();

	const result: number[] = [];
	for (let year = currentYear; year >= RESULTS_FIRST_YEAR; year--) {
		result.push(year);
	}

	return result;
};

const toTierNumber = (key: SelectKey | null) =>
	Number(key) as TournamentTierNumber;

const isDefaultFilters = (
	filters: Record<keyof typeof DEFAULT_FILTERS, unknown>,
) =>
	Object.entries(DEFAULT_FILTERS).every(
		([key, value]) => filters[key as keyof typeof DEFAULT_FILTERS] === value,
	);
