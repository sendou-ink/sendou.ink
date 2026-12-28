import { createMemo, createSignal, For, onSettled } from "solid-js";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { Input } from "~/components/Input";
import {
	ChevronDown,
	ChevronUp,
	Hand,
	MousePointerClick,
	Search,
} from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { useTierListState } from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import * as ItemPoolRules from "../core/ItemPool";
import type { TierListPlacementMode } from "../hooks/useTierList";
import { useTierListDnd } from "../tier-list-maker-dnd";
import type { TierListItem } from "../tier-list-maker-schemas";
import { FilterChip } from "./FilterChip";
import { ItemPool } from "./ItemPool";
import styles from "./PoolPane.module.css";

const ITEM_TYPES = [
	{ type: "main-weapon", translationKey: "mainWeapons" },
	{ type: "sub-weapon", translationKey: "subWeapons" },
	{ type: "special-weapon", translationKey: "specialWeapons" },
	{ type: "stage", translationKey: "stages" },
	{ type: "mode", translationKey: "modes" },
	{ type: "stage-mode", translationKey: "stageModes" },
	{ type: "ability", translationKey: "abilities" },
] as const satisfies Array<{
	type: TierListItem["type"];
	translationKey: string;
}>;

const PLACEMENT_MODES = [
	{ mode: "track", translationKey: "placementModeTrack", Icon: Hand },
	{
		mode: "click",
		translationKey: "placementModeClick",
		Icon: MousePointerClick,
	},
] as const satisfies Array<{
	mode: TierListPlacementMode;
	translationKey: string;
	Icon: typeof Hand;
}>;

/**
 * Everything about the items: which type the pool offers, how they are placed, the filters and
 * the items themselves. A side panel next to the tiers, docked to the bottom of a narrow screen.
 * The whole pane takes a drop, returning the item to the pool. Docked, it slides out of the way
 * while an item of the pool is being placed or a tier is being moved, uncovering the tiers behind it.
 */
export function PoolPane() {
	const { t } = useTranslation(["tier-list-maker", "common"]);
	const {
		params,
		setParams,
		availableItems,
		placementMode,
		setPlacementMode,
		isPlacingFromPool,
		isReorderingTiers,
	} = useTierListState();
	const dnd = useTierListDnd();
	const [searchText, setSearchText] = createSignal("");
	const [isCollapsed, setIsCollapsed] = createSignal(false);
	const itemName = useItemName();
	let pane!: HTMLElement;

	onSettled(() => dnd.registerDroppable(DragIds.POOL_ID, pane));
	onSettled(() => trackTopInViewport(pane));

	const isSearching = () => searchText().trim() !== "";
	const items = createMemo(() =>
		isSearching()
			? availableItems().filter((item) =>
					ItemPoolRules.matchesSearch({
						item,
						name: itemName(item),
						searchText: searchText(),
					}),
				)
			: availableItems(),
	);

	return (
		<section
			ref={pane}
			class={[
				styles.pane,
				{
					[styles.collapsed]: isCollapsed(),
					[styles.outOfTheWay]: isPlacingFromPool() || isReorderingTiers(),
				},
			]}
			aria-label={t("tier-list-maker:pool")}
			data-drag-over={String(dnd.overId() === DragIds.POOL_ID)}
		>
			<div class={styles.header}>
				<div class={styles.headerRow}>
					<SendouSelect
						class={styles.typeSelect}
						aria-label={t("tier-list-maker:itemType")}
						selectedKey={params.type}
						onSelectionChange={(key) =>
							setParams((draft) => {
								draft.type = key as TierListItem["type"];
							})
						}
						items={ITEM_TYPES}
					>
						{(itemTypeOption) => (
							<SendouSelectItem id={itemTypeOption.type}>
								{t(`tier-list-maker:${itemTypeOption.translationKey}`)}
							</SendouSelectItem>
						)}
					</SendouSelect>
					<SendouChipRadioGroup aria-label={t("tier-list-maker:placementMode")}>
						{PLACEMENT_MODES.map((placementModeOption) => (
							<SendouChipRadio
								name="tier-list-placement-mode"
								value={placementModeOption.mode}
								checked={placementMode() === placementModeOption.mode}
								onChange={(value) =>
									setPlacementMode(value as TierListPlacementMode)
								}
								title={t(
									`tier-list-maker:${placementModeOption.translationKey}`,
								)}
							>
								<placementModeOption.Icon
									class={styles.placementIcon}
									aria-hidden="true"
								/>
								<span class={styles.placementText}>
									{t(`tier-list-maker:${placementModeOption.translationKey}`)}
								</span>
							</SendouChipRadio>
						))}
					</SendouChipRadioGroup>
					<button
						type="button"
						class={styles.collapseButton}
						aria-expanded={!isCollapsed() ? "true" : "false"}
						aria-label={t(
							isCollapsed()
								? "tier-list-maker:showPool"
								: "tier-list-maker:hidePool",
						)}
						onClick={() => setIsCollapsed(!isCollapsed())}
					>
						{isCollapsed() ? <ChevronUp /> : <ChevronDown />}
					</button>
				</div>
				<div class={styles.collapsible}>
					<Input
						type="search"
						value={searchText()}
						onChange={(event) => setSearchText(event.currentTarget.value)}
						placeholder={t("common:search.placeholder")}
						aria-label={t("common:search")}
						icon={<Search />}
					/>
					<PoolFilters />
				</div>
			</div>
			<div class={[styles.items, styles.collapsible]}>
				<ItemPool
					items={items()}
					emptyText={isSearching() ? t("common:search.noResults") : undefined}
				/>
			</div>
		</section>
	);
}

function PoolFilters() {
	const { t } = useTranslation(["tier-list-maker", "common", "game-misc"]);
	const { params, setParams } = useTierListState();

	const toggleMode = (mode: ModeShort, isSelected: boolean) =>
		setParams((draft) => {
			draft.modes = isSelected
				? [...draft.modes, mode]
				: draft.modes.filter((selectedMode) => selectedMode !== mode);
		});

	return (
		<div class={styles.filters}>
			<FilterChip
				isSelected={params.canAddDuplicates}
				onChange={(isSelected) =>
					setParams((draft) => {
						draft.canAddDuplicates = isSelected;
					})
				}
			>
				{t("tier-list-maker:allowDuplicates")}
			</FilterChip>
			{params.type === "main-weapon" ? (
				<>
					<FilterChip
						isSelected={params.hideAltKits}
						onChange={(isSelected) =>
							setParams((draft) => {
								draft.hideAltKits = isSelected;
							})
						}
					>
						{t("tier-list-maker:hideAltKits")}
					</FilterChip>
					<FilterChip
						isSelected={params.hideAltSkins}
						onChange={(isSelected) =>
							setParams((draft) => {
								draft.hideAltSkins = isSelected;
							})
						}
					>
						{t("tier-list-maker:hideAltSkins")}
					</FilterChip>
				</>
			) : null}
			{params.type === "stage-mode" ? (
				// biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own box into the chip row
				<div
					class={styles.modeFilters}
					role="group"
					aria-label={t("tier-list-maker:modes")}
				>
					<For each={modesShort}>
						{(mode) => (
							<FilterChip
								isSelected={params.modes.includes(mode)}
								onChange={(isSelected) => toggleMode(mode, isSelected)}
								title={t(`game-misc:MODE_LONG_${mode}`)}
							>
								{t(`common:modes.short.${mode}`)}
							</FilterChip>
						)}
					</For>
				</div>
			) : null}
		</div>
	);
}

function useItemName() {
	const { t } = useTranslation(["weapons", "game-misc"]);

	return (item: TierListItem) => {
		switch (item.type) {
			case "main-weapon":
				return t(`weapons:MAIN_${item.id}`);
			case "sub-weapon":
				return t(`weapons:SUB_${item.id}`);
			case "special-weapon":
				return t(`weapons:SPECIAL_${item.id}`);
			case "stage":
				return t(`game-misc:STAGE_${item.id}`);
			case "mode":
				return t(`game-misc:MODE_LONG_${item.id}`);
			case "ability":
				return t(`game-misc:ABILITY_${item.id}`);
			case "stage-mode": {
				const [stageId, mode] = item.id.split("-");
				return `${t(`game-misc:STAGE_${Number(stageId) as StageId}`)} ${t(`game-misc:MODE_LONG_${mode as ModeShort}`)}`;
			}
		}
	};
}

/** Keeps `--pool-pane-top` at the pane's distance from the top of the viewport, so the side panel can reach down to the bottom ad from wherever it starts before it sticks. Returns the cleanup. */
function trackTopInViewport(pane: HTMLElement) {
	let top: number | null = null;
	const update = () => {
		const nextTop = Math.round(pane.getBoundingClientRect().top);
		if (nextTop === top) return;

		top = nextTop;
		pane.style.setProperty("--pool-pane-top", `${top}px`);
	};

	update();
	window.addEventListener("scroll", update, { passive: true });
	window.addEventListener("resize", update);
	// an ad loading in above the workspace moves the pane without a scroll
	const resizeObserver = new ResizeObserver(update);
	resizeObserver.observe(document.body);

	return () => {
		window.removeEventListener("scroll", update);
		window.removeEventListener("resize", update);
		resizeObserver.disconnect();
	};
}
