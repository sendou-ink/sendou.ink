import * as R from "remeda";
import {
	createMemo,
	createSignal,
	For,
	onFlush,
	Show,
	snapshot,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { SendouSwitch } from "~/components/elements/Switch";
import { UserSearch } from "~/components/elements/UserSearch";
import {
	FilterBar,
	type FilterBarPill,
} from "~/components/filter-bar/FilterBar";
import { Star, X } from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { calendarFilterTags } from "~/features/calendar/calendar-schemas";
import { calendarSearchParams } from "~/features/calendar/calendar-search-params";
import type { CalendarFilters } from "~/features/calendar/calendar-types";
import {
	TIER_NUMBERS,
	tierNumberToName,
} from "~/features/tournament/core/tiering";
import {
	CheckboxGroupFormField,
	RadioGroupFormField,
} from "~/form/fields/InputGroupFormField";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { gamesShort, versusShort } from "~/modules/in-game-lists/games";
import { modesShortWithSpecial } from "~/modules/in-game-lists/modes";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import { isDeepEqual } from "~/utils/deep-equal";
import * as mutations from "../api/calendar-mutations";
import type { CalendarWeekData } from "../api/calendar-queries";
import * as CalendarEvent from "../core/CalendarEvent";

export function FiltersBar(props: { data: CalendarWeekData }) {
	const { t } = useTranslation(["calendar", "common", "forms"]);
	const user = useUser();
	const [params, setParams] = useSearchParamsTyped(calendarSearchParams);
	const saveFiltersAsDefault = useMutation(mutations.saveFiltersAsDefault);

	// once edited the URL is the whole truth, and it is ahead of the query while a change loads;
	// equal filters from a revalidation keep the popovers' half typed drafts
	const filters = createMemo(
		() => {
			// always read: switching sources mid navigation never commits it with @solidjs/signals 2.0.6
			const loadedFilters = props.data.filters;

			return params().useDefaults
				? loadedFilters
				: R.pick(params(), [...CalendarEvent.FILTERS_KEYS]);
		},
		{ equals: isDeepEqual },
	);
	const defaults = CalendarEvent.defaultFilters();
	const viewedDayMonthYear = () => {
		const { day, month, year } = params();

		return day !== null && month !== null && year !== null
			? { day, month, year }
			: null;
	};

	const tagItems = () =>
		calendarFilterTags.map((tag) => ({
			label: t(`forms:options.tag.${tag}`),
			value: tag,
		}));

	const writeFilters = (partial: Partial<CalendarFilters>) => {
		setParams({ ...snapshot(filters()), ...partial, useDefaults: false });
	};

	const modesFormatted = () => {
		const parts: string[] = [];
		if (filters().modes.length < modesShortWithSpecial.length) {
			parts.push(filters().modes.join(", "));
		}
		if (filters().modesExact) {
			parts.push(t("calendar:filter.exactModes"));
		}

		return parts.length > 0 ? parts.join(" · ") : null;
	};

	const eventTypeFormatted = () => {
		const parts: string[] = [];
		if (filters().games.length < gamesShort.length) {
			parts.push(filters().games.join(", "));
		}
		if (filters().preferredVersus.length < versusShort.length) {
			parts.push(filters().preferredVersus.join(", "));
		}
		if (filters().isSendou) {
			parts.push(t("calendar:filterBar.sendou"));
		}
		if (filters().isRanked) {
			parts.push(t("calendar:filterBar.ranked"));
		}
		if (filters().hasTrophy) {
			parts.push(t("calendar:filterBar.trophy"));
		}

		return parts.length > 0 ? parts.join(" · ") : null;
	};

	const tierFormatted = () => {
		if (
			filters().minTier === defaults.minTier &&
			filters().maxTier === defaults.maxTier
		) {
			return null;
		}

		const bestTier = tierNumberToName(filters().minTier);
		const worstTier = tierNumberToName(filters().maxTier);

		return bestTier === worstTier ? bestTier : `${bestTier}–${worstTier}`;
	};

	const tagsFormatted = () => {
		const parts: string[] = [];
		if (filters().tagsIncluded.length > 0) {
			parts.push(`+${filters().tagsIncluded.length}`);
		}
		if (filters().tagsExcluded.length > 0) {
			parts.push(`−${filters().tagsExcluded.length}`);
		}

		return parts.length > 0 ? parts.join(" · ") : null;
	};

	const organizersFormatted = () => {
		const parts: string[] = [];
		if (filters().orgsIncluded.length > 0) {
			parts.push(`+${filters().orgsIncluded.length}`);
		}
		const excludedCount =
			filters().orgsExcluded.length + filters().authorIdsExcluded.length;
		if (excludedCount > 0) {
			parts.push(`−${excludedCount}`);
		}

		return parts.length > 0 ? parts.join(" · ") : null;
	};

	const timeAndSizeFormatted = () => {
		const parts: string[] = [];
		if (filters().preferredStartTime !== "ANY") {
			parts.push(
				t(
					`calendar:filter.startTime.${filters().preferredStartTime.toLowerCase() as Lowercase<Exclude<CalendarFilters["preferredStartTime"], "ANY">>}`,
				),
			);
		}
		if (filters().minTeamCount > 0) {
			parts.push(`${filters().minTeamCount}+`);
		}

		return parts.length > 0 ? parts.join(" · ") : null;
	};

	// the pills are kept stable, their changing values read through getters
	const pills: FilterBarPill[] = [
		{
			key: "modes",
			get name() {
				return t("calendar:filter.modes");
			},
			get formattedValue() {
				return modesFormatted();
			},
			onRemove: () =>
				writeFilters({ modes: defaults.modes, modesExact: false }),
			testId: "modes-filter",
			get popover() {
				return (
					<div class="stack md items-start">
						<CheckboxGroupFormField
							name="modes"
							label={t("calendar:filter.modes")}
							items={[
								{ label: t("forms:modes.TW"), value: "TW" },
								{ label: t("forms:modes.SZ"), value: "SZ" },
								{ label: t("forms:modes.TC"), value: "TC" },
								{ label: t("forms:modes.RM"), value: "RM" },
								{ label: "Salmon Run", value: "SR" },
								{ label: t("forms:modes.CB"), value: "CB" },
								{ label: "Tricolor", value: "TB" },
							]}
							value={filters().modes}
							onChange={(modes) =>
								modes.length > 0 ? writeFilters({ modes }) : undefined
							}
							minLength={1}
							onBlur={() => {}}
						/>
						<SendouSwitch
							isSelected={filters().modesExact}
							onChange={(modesExact) => writeFilters({ modesExact })}
						>
							{t("calendar:filter.exactModes")}
						</SendouSwitch>
					</div>
				);
			},
		},
		{
			key: "eventType",
			get name() {
				return t("calendar:filterBar.eventType");
			},
			get formattedValue() {
				return eventTypeFormatted();
			},
			onRemove: () =>
				writeFilters({
					games: defaults.games,
					preferredVersus: defaults.preferredVersus,
					isSendou: false,
					isRanked: false,
					hasTrophy: false,
				}),
			testId: "event-type-filter",
			get popover() {
				return (
					<div class="stack md items-start">
						<CheckboxGroupFormField
							name="games"
							label={t("calendar:filter.games")}
							items={gamesShort.map((game) => ({
								label: t(`forms:options.game.${game}`),
								value: game,
							}))}
							value={filters().games}
							onChange={(games) =>
								games.length > 0 ? writeFilters({ games }) : undefined
							}
							minLength={1}
							onBlur={() => {}}
						/>
						<CheckboxGroupFormField
							name="preferredVersus"
							label={t("calendar:filter.vs")}
							items={versusShort.map((versus) => ({
								label: versus,
								value: versus,
							}))}
							value={filters().preferredVersus}
							onChange={(preferredVersus) =>
								preferredVersus.length > 0
									? writeFilters({ preferredVersus })
									: undefined
							}
							minLength={1}
							onBlur={() => {}}
						/>
						<SendouSwitch
							isSelected={filters().isSendou}
							onChange={(isSendou) => writeFilters({ isSendou })}
						>
							{t("calendar:filter.isSendou")}
						</SendouSwitch>
						<SendouSwitch
							isSelected={filters().isRanked}
							onChange={(isRanked) => writeFilters({ isRanked })}
						>
							{t("calendar:filter.isRanked")}
						</SendouSwitch>
						<SendouSwitch
							isSelected={filters().hasTrophy}
							onChange={(hasTrophy) => writeFilters({ hasTrophy })}
						>
							{t("calendar:filter.hasTrophy")}
						</SendouSwitch>
					</div>
				);
			},
		},
		{
			key: "tier",
			get name() {
				return t("calendar:filterBar.tier");
			},
			get formattedValue() {
				return tierFormatted();
			},
			onRemove: () =>
				writeFilters({
					minTier: defaults.minTier,
					maxTier: defaults.maxTier,
				}),
			testId: "tier-filter",
			get popover() {
				return (
					<div class="stack md">
						<TierSelect
							label={t("calendar:filter.minTier")}
							value={filters().minTier}
							onChange={(minTier) =>
								writeFilters({
									minTier,
									maxTier: Math.max(minTier, filters().maxTier),
								})
							}
						/>
						<TierSelect
							label={t("calendar:filter.maxTier")}
							value={filters().maxTier}
							onChange={(maxTier) =>
								writeFilters({
									maxTier,
									minTier: Math.min(maxTier, filters().minTier),
								})
							}
						/>
					</div>
				);
			},
		},
		{
			key: "tags",
			get name() {
				return t("calendar:filterBar.tags");
			},
			get formattedValue() {
				return tagsFormatted();
			},
			onRemove: () => writeFilters({ tagsIncluded: [], tagsExcluded: [] }),
			testId: "tags-filter",
			get popover() {
				return (
					<div class="stack md items-start">
						<CheckboxGroupFormField
							name="tagsIncluded"
							label={t("calendar:filter.tagsIncluded")}
							items={tagItems()}
							value={filters().tagsIncluded}
							onChange={(tagsIncluded) =>
								writeFilters({
									tagsIncluded,
									tagsExcluded: filters().tagsExcluded.filter(
										(tag) => !tagsIncluded.includes(tag),
									),
								})
							}
							minLength={0}
							onBlur={() => {}}
						/>
						<CheckboxGroupFormField
							name="tagsExcluded"
							label={t("calendar:filter.tagsExcluded")}
							items={tagItems()}
							value={filters().tagsExcluded}
							onChange={(tagsExcluded) =>
								writeFilters({
									tagsExcluded,
									tagsIncluded: filters().tagsIncluded.filter(
										(tag) => !tagsExcluded.includes(tag),
									),
								})
							}
							minLength={0}
							onBlur={() => {}}
						/>
					</div>
				);
			},
		},
		{
			key: "organizers",
			get name() {
				return t("calendar:filterBar.organizers");
			},
			get formattedValue() {
				return organizersFormatted();
			},
			onRemove: () =>
				writeFilters({
					orgsIncluded: [],
					orgsExcluded: [],
					authorIdsExcluded: [],
				}),
			testId: "organizers-filter",
			get popover() {
				return (
					<div class="stack md">
						<OrgListEditor
							label={t("calendar:filter.orgsIncluded")}
							values={filters().orgsIncluded}
							onChange={(orgsIncluded) => writeFilters({ orgsIncluded })}
							disabled={filters().orgsExcluded.length > 0}
						/>
						<OrgListEditor
							label={t("calendar:filter.orgsExcluded")}
							values={filters().orgsExcluded}
							onChange={(orgsExcluded) => writeFilters({ orgsExcluded })}
							disabled={filters().orgsIncluded.length > 0}
						/>
						<ExcludedAuthorsEditor
							label={t("calendar:filter.authorIdsExcluded")}
							values={filters().authorIdsExcluded}
							onChange={(authorIdsExcluded) =>
								writeFilters({ authorIdsExcluded })
							}
						/>
					</div>
				);
			},
		},
		{
			key: "timeAndSize",
			get name() {
				return t("calendar:filterBar.timeAndSize");
			},
			get formattedValue() {
				return timeAndSizeFormatted();
			},
			onRemove: () =>
				writeFilters({ preferredStartTime: "ANY", minTeamCount: 0 }),
			testId: "time-and-size-filter",
			get popover() {
				return (
					<div class="stack md">
						<RadioGroupFormField
							name="preferredStartTime"
							label={t("calendar:filter.startTime")}
							items={[
								{ label: t("calendar:filter.startTime.any"), value: "ANY" },
								{ label: t("calendar:filter.startTime.eu"), value: "EU" },
								{ label: t("calendar:filter.startTime.na"), value: "NA" },
								{ label: t("calendar:filter.startTime.au"), value: "AU" },
							]}
							value={filters().preferredStartTime}
							onChange={(preferredStartTime) =>
								writeFilters({ preferredStartTime })
							}
							onBlur={() => {}}
						/>
						<label class="stack xs mb-0">
							{t("calendar:filter.minTeamCount")}
							<input
								class="w-full"
								type="number"
								min={0}
								value={filters().minTeamCount > 0 ? filters().minTeamCount : ""}
								onInput={(e) =>
									writeFilters({
										minTeamCount: Math.max(
											0,
											Number(e.currentTarget.value) || 0,
										),
									})
								}
							/>
						</label>
					</div>
				);
			},
		},
	];

	return (
		<FilterBar
			pills={pills}
			onReset={
				!CalendarEvent.isDefaultFilters(filters())
					? () => writeFilters(defaults)
					: undefined
			}
			actions={
				user() && props.data.canSaveAsDefault ? (
					<SendouButton
						icon={<Star />}
						isDisabled={saveFiltersAsDefault.pending()}
						onClick={() =>
							void saveFiltersAsDefault({
								filters: snapshot(filters()),
								viewed: viewedDayMonthYear(),
							})
						}
						data-testid="save-filters-as-default-button"
					>
						{t("common:filterBar.saveAsDefault")}
					</SendouButton>
				) : null
			}
		/>
	);
}

function TierSelect(props: {
	label: string;
	value: number;
	onChange: (value: number) => void;
}) {
	return (
		<SendouSelect
			label={props.label}
			items={TIER_NUMBERS.map((tier) => ({ id: tier }))}
			selectedKey={props.value}
			onSelectionChange={(key) => props.onChange(Number(key))}
		>
			{(item) => (
				<SendouSelectItem id={item.id}>
					{tierNumberToName(item.id)}
				</SendouSelectItem>
			)}
		</SendouSelect>
	);
}

function OrgListEditor(props: {
	label: string;
	values: string[];
	onChange: (values: string[]) => void;
	disabled: boolean;
}) {
	const { t } = useTranslation(["common"]);
	const [draft, setDraft] = createSignal("");

	const addDraft = () => {
		const org = draft().trim();
		if (!org || props.values.includes(org)) return;

		setDraft("");
		onFlush(() => props.onChange([...props.values, org]));
	};

	return (
		<div class="stack xs">
			<span class="text-sm font-semi-bold">{props.label}</span>
			<For each={props.values}>
				{(org) => (
					<div class="stack horizontal xs items-center">
						<span class="text-sm">{org}</span>
						<SendouButton
							icon={<X />}
							variant="minimal-destructive"
							size="miniscule"
							aria-label={`Remove ${org}`}
							onClick={() =>
								props.onChange(props.values.filter((value) => value !== org))
							}
						/>
					</div>
				)}
			</For>
			{props.values.length < 10 ? (
				<div class="stack horizontal xs items-center">
					<input
						class="w-full"
						value={draft()}
						maxlength={100}
						disabled={props.disabled}
						aria-label={props.label}
						onInput={(e) => setDraft(e.currentTarget.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter") {
								e.preventDefault();
								addDraft();
							}
						}}
					/>
					<SendouButton
						variant="minimal"
						size="small"
						isDisabled={props.disabled || draft().trim().length === 0}
						onClick={addDraft}
					>
						{t("common:actions.add")}
					</SendouButton>
				</div>
			) : null}
		</div>
	);
}

function ExcludedAuthorsEditor(props: {
	label: string;
	values: number[];
	onChange: (values: number[]) => void;
}) {
	return (
		<div class="stack xs">
			<span class="text-sm font-semi-bold">{props.label}</span>
			<For each={props.values}>
				{(userId) => (
					<div class="stack horizontal xs items-center">
						<UserSearch initialUserId={userId} isDisabled />
						<SendouButton
							icon={<X />}
							variant="minimal-destructive"
							size="miniscule"
							aria-label="Remove excluded author"
							onClick={() =>
								props.onChange(props.values.filter((value) => value !== userId))
							}
						/>
					</div>
				)}
			</For>
			{props.values.length < 10 ? (
				// keyed on the count so the search clears after a pick
				<Show when={String(props.values.length)} keyed>
					{(_valuesCount) => (
						<UserSearch
							onChange={(user) => {
								if (user && !props.values.includes(user.id)) {
									props.onChange([...props.values, user.id]);
								}
							}}
						/>
					)}
				</Show>
			) : null}
		</div>
	);
}
