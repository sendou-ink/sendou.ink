// twin-of: FilterLayout.tsx@0447d37c435b
import type { JSX } from "@solidjs/web";
import { createMemo, createUniqueId, For, Show } from "solid-js";
import {
	ChevronDown,
	ChevronRight,
	RotateCcw,
	SlidersHorizontal,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SendouBottomSheet } from "../elements/BottomSheet";
import { SendouButton } from "../elements/Button";
import styles from "./FilterLayout.module.css";

/**
 * A filter of the layout. Its texts are shown in several places at once (sidebar, bottom sheet, summary),
 * so they are strings and the content is a render function. Keep the filter objects stable, reading
 * changing values through getters: a filter whose `content` function changes renders its content anew.
 */
export interface FilterLayoutFilter {
	key: string;
	/** Translated filter name shown as the section heading. */
	name: string;
	icon: JSX.Element;
	/** Translated current value shown next to the name. Null when the filter is at its default. */
	formattedValue: string | null;
	/** One label per active condition for the collapsed summary, defaults to `formattedValue`. */
	activeLabels?: string[];
	/** Section content. Inputs inside write search params directly (instant apply). Called once per panel, so ids should come from `createUniqueId`. */
	content: () => JSX.Element;
	testId?: string;
}

interface ActiveLabel {
	key: string;
	label: string;
}

/**
 * Results with their filters: a sidebar next to them when there is room, otherwise a summary
 * button above them opening the same filters in a bottom sheet. Logged out users get only the results.
 */
export function FilterLayout(props: {
	filters: FilterLayoutFilter[];
	/** Resets every filter to its default. Renders the clear all button while filters are active. */
	onClearAll?: () => void;
	/** Label of the button closing the bottom sheet, e.g. "Show builds". */
	showResultsText: string;
	/** Shown above the results while filters are active, e.g. "142 builds". */
	filteredResultsText?: string;
	children: JSX.Element;
}) {
	const user = useUser();
	const filters = createMemo(() => props.filters);
	const activeLabels = createMemo(() =>
		filters().flatMap((filter) =>
			filterActiveLabels(filter).map((label, i) => ({
				key: `${filter.key}-${i}`,
				label,
			})),
		),
	);
	const activeCount = () => activeLabels().length;
	const onClearAll = () => (activeCount() > 0 ? props.onClearAll : undefined);

	return (
		<Show
			when={user()}
			fallback={<div class={styles.results}>{props.children}</div>}
		>
			<div class={styles.container}>
				<div class={styles.layout}>
					<div class={styles.mobileOnly}>
						<FilterSheet
							filters={filters()}
							activeLabels={activeLabels()}
							onClearAll={onClearAll()}
							showResultsText={props.showResultsText}
						/>
					</div>
					<aside class={[styles.sidebar, styles.desktopOnly]}>
						<PanelHeader
							activeCount={activeCount()}
							onClearAll={onClearAll()}
						/>
						<For each={filters()} keyed={(filter) => filter.key}>
							{(filter) => <FilterSection filter={filter()} collapsible />}
						</For>
					</aside>
					<div class={styles.results}>
						{activeCount() > 0 && props.filteredResultsText ? (
							<div
								class={styles.filteredResultsText}
								data-testid="filtered-results-text"
							>
								{props.filteredResultsText}
							</div>
						) : null}
						{props.children}
					</div>
				</div>
			</div>
		</Show>
	);
}

function FilterSheet(props: {
	filters: FilterLayoutFilter[];
	activeLabels: ActiveLabel[];
	onClearAll?: () => void;
	showResultsText: string;
}) {
	const { t } = useTranslation(["common"]);
	const sheetId = createUniqueId();
	// the sheet's content mounts on open, so a press before hydration would show it empty
	const isHydrated = useHydrated();

	return (
		<>
			<button
				type="button"
				class={styles.sheetTrigger}
				data-testid="filters-sheet-button"
				popovertarget={isHydrated() ? sheetId : undefined}
			>
				<SlidersHorizontal class={styles.sheetTriggerIcon} />
				<span class={styles.sheetTriggerTexts}>
					<span class={styles.sheetTriggerTitle}>
						{t("common:filterLayout.filters")}
						{props.activeLabels.length > 0 ? (
							<CountBadge count={props.activeLabels.length} />
						) : null}
					</span>
					{props.activeLabels.length > 0 ? (
						<span class={styles.sheetTriggerSummary}>
							<For
								each={props.activeLabels}
								keyed={(activeLabel) => activeLabel.key}
							>
								{(activeLabel, i) => (
									<>
										{i() > 0 ? " · " : null}
										{activeLabel().label}
									</>
								)}
							</For>
						</span>
					) : null}
				</span>
				<ChevronRight class={styles.sheetTriggerChevron} />
			</button>
			<SendouBottomSheet
				id={sheetId}
				title={t("common:filterLayout.filters")}
				icon={<SlidersHorizontal size={18} />}
				headerActions={
					<>
						{props.activeLabels.length > 0 ? (
							<CountBadge count={props.activeLabels.length} />
						) : null}
						{props.onClearAll ? (
							<ClearAllButton
								class="ml-auto"
								onClick={() => props.onClearAll?.()}
							/>
						) : null}
					</>
				}
				footer={
					<SendouButton
						class="w-full"
						popovertarget={sheetId}
						popovertargetaction="hide"
					>
						{props.showResultsText}
					</SendouButton>
				}
			>
				<div class={styles.sheetBody}>
					<For each={props.filters} keyed={(filter) => filter.key}>
						{(filter) => <FilterSection filter={filter()} />}
					</For>
				</div>
			</SendouBottomSheet>
		</>
	);
}

function PanelHeader(props: { activeCount: number; onClearAll?: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<div class={styles.panelHeader}>
			<SlidersHorizontal class={styles.accentIcon} />
			<h2 class={styles.panelTitle}>{t("common:filterLayout.filters")}</h2>
			{props.activeCount > 0 ? <CountBadge count={props.activeCount} /> : null}
			{props.onClearAll ? (
				<ClearAllButton class="ml-auto" onClick={() => props.onClearAll?.()} />
			) : null}
		</div>
	);
}

function ClearAllButton(props: { class?: string; onClick: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouButton
			class={props.class}
			variant="minimal"
			size="small"
			icon={<RotateCcw />}
			onClick={() => props.onClick()}
			data-testid="clear-all-filters"
		>
			{t("common:filterLayout.clearAll")}
		</SendouButton>
	);
}

function FilterSection(props: {
	filter: FilterLayoutFilter;
	collapsible?: boolean;
}) {
	const heading = () => (
		<>
			{props.collapsible ? (
				<span class={styles.sectionIcon}>{props.filter.icon}</span>
			) : null}
			<span>{props.filter.name}</span>
			{props.filter.formattedValue !== null ? (
				<span class={styles.sectionValue}>{props.filter.formattedValue}</span>
			) : null}
		</>
	);

	return (
		<Show
			when={props.collapsible}
			fallback={
				<section class={styles.section} data-testid={props.filter.testId}>
					<h3 class={styles.sectionHeading}>{heading()}</h3>
					{props.filter.content()}
				</section>
			}
		>
			<details
				class={styles.collapsibleSection}
				data-testid={props.filter.testId}
				open
			>
				<summary class={styles.sectionSummary}>
					{heading()}
					<ChevronDown class={styles.sectionChevron} />
				</summary>
				<div class={styles.sectionContent}>{props.filter.content()}</div>
			</details>
		</Show>
	);
}

function CountBadge(props: { count: number }) {
	return <span class={styles.countBadge}>{props.count}</span>;
}

function filterActiveLabels(filter: FilterLayoutFilter) {
	if (filter.activeLabels) return filter.activeLabels;

	return filter.formattedValue !== null ? [filter.formattedValue] : [];
}
