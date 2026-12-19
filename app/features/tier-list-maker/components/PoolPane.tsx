import { useDroppable } from "@dnd-kit/core";
import clsx from "clsx";
import {
	ChevronDown,
	ChevronUp,
	Hand,
	MousePointerClick,
	Search,
} from "lucide-react";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSelect, SendouSelectItem } from "~/components/elements/Select";
import { Input } from "~/components/Input";
import { useIsomorphicLayoutEffect } from "~/hooks/useIsomorphicLayoutEffect";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { useTierListState } from "../contexts/TierListContext";
import * as DragIds from "../core/DragIds";
import * as ItemPoolRules from "../core/ItemPool";
import type { TierListPlacementMode } from "../hooks/useTierList";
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
		itemType,
		setItemType,
		availableItems,
		placementMode,
		setPlacementMode,
		isPlacingFromPool,
		isReorderingTiers,
	} = useTierListState();
	const { setNodeRef, isOver } = useDroppable({ id: DragIds.POOL_ID });
	const paneRef = useRef<HTMLElement | null>(null);
	useTopInViewportVariable(paneRef);
	const [searchText, setSearchText] = useState("");
	const [isCollapsed, setIsCollapsed] = useState(false);
	const itemName = useItemName();

	const isSearching = searchText.trim() !== "";
	const items = isSearching
		? availableItems.filter((item) =>
				ItemPoolRules.matchesSearch({
					item,
					name: itemName(item),
					searchText,
				}),
			)
		: availableItems;

	return (
		<section
			ref={(node) => {
				setNodeRef(node);
				paneRef.current = node;
			}}
			className={clsx(styles.pane, {
				[styles.collapsed]: isCollapsed,
				[styles.outOfTheWay]: isPlacingFromPool || isReorderingTiers,
			})}
			aria-label={t("tier-list-maker:pool")}
			data-drag-over={isOver}
		>
			<div className={styles.header}>
				<div className={styles.headerRow}>
					<SendouSelect
						className={styles.typeSelect}
						aria-label={t("tier-list-maker:itemType")}
						selectedKey={itemType}
						onSelectionChange={(key) =>
							setItemType(key as TierListItem["type"])
						}
						items={ITEM_TYPES}
					>
						{({ type, translationKey }) => (
							<SendouSelectItem key={type} id={type}>
								{t(`tier-list-maker:${translationKey}`)}
							</SendouSelectItem>
						)}
					</SendouSelect>
					<SendouChipRadioGroup aria-label={t("tier-list-maker:placementMode")}>
						{PLACEMENT_MODES.map(({ mode, translationKey, Icon }) => (
							<SendouChipRadio
								key={mode}
								name="tier-list-placement-mode"
								value={mode}
								checked={placementMode === mode}
								onChange={(value) =>
									setPlacementMode(value as TierListPlacementMode)
								}
								title={t(`tier-list-maker:${translationKey}`)}
							>
								<Icon className={styles.placementIcon} aria-hidden />
								<span className={styles.placementText}>
									{t(`tier-list-maker:${translationKey}`)}
								</span>
							</SendouChipRadio>
						))}
					</SendouChipRadioGroup>
					<button
						type="button"
						className={styles.collapseButton}
						aria-expanded={!isCollapsed}
						aria-label={t(
							isCollapsed
								? "tier-list-maker:showPool"
								: "tier-list-maker:hidePool",
						)}
						onClick={() => setIsCollapsed(!isCollapsed)}
					>
						{isCollapsed ? <ChevronUp /> : <ChevronDown />}
					</button>
				</div>
				<div className={styles.collapsible}>
					<Input
						type="search"
						value={searchText}
						onChange={(event) => setSearchText(event.target.value)}
						placeholder={t("common:search.placeholder")}
						aria-label={t("common:search")}
						icon={<Search />}
					/>
					<PoolFilters />
				</div>
			</div>
			<div className={clsx(styles.items, styles.collapsible)}>
				<ItemPool
					items={items}
					emptyText={isSearching ? t("common:search.noResults") : undefined}
				/>
			</div>
		</section>
	);
}

function PoolFilters() {
	const { t } = useTranslation(["tier-list-maker", "common", "game-misc"]);
	const {
		itemType,
		hideAltKits,
		setHideAltKits,
		hideAltSkins,
		setHideAltSkins,
		canAddDuplicates,
		setCanAddDuplicates,
		selectedModes,
		setSelectedModes,
	} = useTierListState();

	const toggleMode = (mode: ModeShort, isSelected: boolean) =>
		setSelectedModes(
			isSelected
				? [...selectedModes, mode]
				: selectedModes.filter((selectedMode) => selectedMode !== mode),
		);

	return (
		<div className={styles.filters}>
			<FilterChip isSelected={canAddDuplicates} onChange={setCanAddDuplicates}>
				{t("tier-list-maker:allowDuplicates")}
			</FilterChip>
			{itemType === "main-weapon" ? (
				<>
					<FilterChip isSelected={hideAltKits} onChange={setHideAltKits}>
						{t("tier-list-maker:hideAltKits")}
					</FilterChip>
					<FilterChip isSelected={hideAltSkins} onChange={setHideAltSkins}>
						{t("tier-list-maker:hideAltSkins")}
					</FilterChip>
				</>
			) : null}
			{itemType === "stage-mode" ? (
				// biome-ignore lint/a11y/useSemanticElements: a fieldset would bring its own box into the chip row
				<div
					className={styles.modeFilters}
					role="group"
					aria-label={t("tier-list-maker:modes")}
				>
					{modesShort.map((mode) => (
						<FilterChip
							key={mode}
							isSelected={selectedModes.includes(mode)}
							onChange={(isSelected) => toggleMode(mode, isSelected)}
							title={t(`game-misc:MODE_LONG_${mode}`)}
						>
							{t(`common:modes.short.${mode}`)}
						</FilterChip>
					))}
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

/** Keeps `--pool-pane-top` at the pane's distance from the top of the viewport, so the side panel can reach down to the bottom ad from wherever it starts before it sticks. */
function useTopInViewportVariable(paneRef: RefObject<HTMLElement | null>) {
	useIsomorphicLayoutEffect(() => {
		const pane = paneRef.current;
		if (!pane) return;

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
	}, [paneRef]);
}
