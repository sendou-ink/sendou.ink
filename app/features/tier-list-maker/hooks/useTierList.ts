import { createMemo, createSignal } from "solid-js";
import * as v from "valibot";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { useSearchParam } from "~/modules/search-params/hooks";
import * as DragIds from "../core/DragIds";
import * as ItemPool from "../core/ItemPool";
import * as TierList from "../core/TierList";
import type { TierListItem, TierListState } from "../tier-list-maker-schemas";
import { tierListMakerSearchParams } from "../tier-list-maker-search-params";

export type TierListPlacementMode = "track" | "click";

const placementModePersisted = PersistedState.define({
	key: "tier-list-maker__placement-mode",
	storage: "local",
	schema: v.picklist(["track", "click"]),
	default: "track" as TierListPlacementMode,
});

/**
 * The tier list maker's state. Values that change are accessors, functions stay functions. The drag
 * handlers take the ids of what is dragged and what it is over (the drag and drop of
 * `tier-list-maker-dnd` calls them as dnd-kit called the React ones).
 */
export function useTierList() {
	const [itemType, setItemType] = useSearchParam(
		tierListMakerSearchParams,
		"type",
	);

	const { tiers, setTiers, persistTiersStateToParams } =
		useSearchParamTiersState();
	const [activeItem, setActiveItem] = createSignal<TierListItem | null>(null);
	const [isReorderingTiers, setIsReorderingTiers] = createSignal(false);
	const [isPlacingFromPool, setIsPlacingFromPool] = createSignal(false);
	let tiersBeforeDrag: TierListState | null = null;

	const [placementMode, setPlacementMode] = usePersistedState(
		placementModePersisted,
	);
	// starts on the top tier in click mode, as React's initial state did
	const [selectedTierId, setSelectedTierId] = createSeededSignal<string | null>(
		() => (placementMode() === "click" ? (tiers().tiers[0]?.id ?? null) : null),
	);

	const handleChangePlacementMode = (mode: TierListPlacementMode) => {
		setPlacementMode(mode);
		setSelectedTierId(mode === "click" ? (tiers().tiers[0]?.id ?? null) : null);
	};

	const [hideAltKits, setHideAltKits] = useSearchParam(
		tierListMakerSearchParams,
		"hideAltKits",
	);

	const [hideAltSkins, setHideAltSkins] = useSearchParam(
		tierListMakerSearchParams,
		"hideAltSkins",
	);

	const [canAddDuplicates, setCanAddDuplicates] = useSearchParam(
		tierListMakerSearchParams,
		"canAddDuplicates",
	);

	const [showTierHeaders, setShowTierHeaders] = useSearchParam(
		tierListMakerSearchParams,
		"showTierHeaders",
	);

	const [title, setTitle] = useSearchParam(tierListMakerSearchParams, "title");

	const [selectedModes, setSelectedModes] = useSearchParam(
		tierListMakerSearchParams,
		"modes",
	);

	const updateTiers = (newState: TierListState) => {
		if (newState === tiers()) return;

		setTiers(newState);
		persistTiersStateToParams(newState);
	};

	const handleDragStart = (activeId: string) => {
		tiersBeforeDrag = tiers();
		const isTierDrag = DragIds.tierIdFromSortableId(activeId) !== null;
		setIsReorderingTiers(isTierDrag);
		if (isTierDrag) return;

		const item = DragIds.parseItemId(activeId);
		if (item) {
			setActiveItem(item);
			setIsPlacingFromPool(TierList.tierOf(tiers(), item) === null);
		}
	};

	const handleDragOver = ({
		activeId,
		overId,
		insertAfterOverItem,
	}: {
		activeId: string;
		overId: string | null;
		/** The dragged item is past the over item's right edge. */
		insertAfterOverItem: boolean;
	}) => {
		if (!overId || DragIds.tierIdFromSortableId(activeId)) {
			return;
		}

		const draggedItem = DragIds.parseItemId(activeId);
		if (!draggedItem) return;

		const overItem = DragIds.parseItemId(overId);
		const overTierId = overId.startsWith("tier-")
			? overId
			: overItem
				? TierList.tierOf(tiers(), overItem)
				: null;

		// same-tier reordering is in handleDragEnd; here it would ping-pong render → dragOver
		if (!overTierId || TierList.tierOf(tiers(), draggedItem) === overTierId) {
			return;
		}

		setTiers(
			TierList.moveItem(tiers(), {
				item: draggedItem,
				toTierId: overTierId,
				overItem,
				insertAfterOverItem,
			}),
		);
	};

	const handleDragEnd = ({
		activeId,
		overId,
	}: {
		activeId: string;
		overId: string | null;
	}) => {
		setActiveItem(null);
		setIsReorderingTiers(false);
		setIsPlacingFromPool(false);

		const draggedTierId = DragIds.tierIdFromSortableId(activeId);
		if (draggedTierId) {
			const overTierId = overId ? DragIds.tierIdFromSortableId(overId) : null;
			if (overTierId) {
				updateTiers(TierList.moveTier(tiers(), draggedTierId, overTierId));
			}
			return;
		}

		// drag over only moved the item in state, the URL is written when the drag ends
		const item = DragIds.parseItemId(activeId);
		if (!overId || !item) {
			persistTiersStateToParams(tiers());
			return;
		}

		const overItem = DragIds.parseItemId(overId);
		const isDroppedInPool =
			overId === DragIds.POOL_ID ||
			(overItem && !TierList.tierOf(tiers(), overItem));

		const newState = isDroppedInPool
			? TierList.removeItem(tiers(), item)
			: overItem
				? TierList.reorderItem(tiers(), item, overItem)
				: tiers();

		setTiers(newState);
		persistTiersStateToParams(newState);
	};

	const handleDragCancel = () => {
		if (tiersBeforeDrag) setTiers(tiersBeforeDrag);
		setActiveItem(null);
		setIsReorderingTiers(false);
		setIsPlacingFromPool(false);
	};

	const handleAddItemToTier = (item: TierListItem, tierId: string) => {
		updateTiers(TierList.addItem(tiers(), tierId, item));
	};

	const handleAddTier = () => {
		updateTiers(TierList.addTier(tiers(), `tier-${Date.now()}`));
	};

	const handleRemoveTier = (tierId: string) => {
		if (selectedTierId() === tierId) {
			setSelectedTierId(null);
		}

		updateTiers(TierList.removeTier(tiers(), tierId));
	};

	const handleRenameTier = (tierId: string, name: string) => {
		updateTiers(TierList.updateTier(tiers(), tierId, { name }));
	};

	const handleChangeTierColor = (tierId: string, color: string) => {
		updateTiers(TierList.updateTier(tiers(), tierId, { color }));
	};

	const getItemsInTier = (tierId: string): TierListItem[] => {
		return tiers().tierItems.get(tierId) || [];
	};

	const handleReset = () => {
		const emptyTiers = TierList.empty();

		updateTiers(emptyTiers);
		setSelectedTierId(
			placementMode() === "click" ? (emptyTiers.tiers[0]?.id ?? null) : null,
		);
	};

	const availableItems = createMemo(() =>
		ItemPool.items({
			state: tiers(),
			type: itemType(),
			canAddDuplicates: canAddDuplicates(),
			hideAltKits: hideAltKits(),
			hideAltSkins: hideAltSkins(),
			modes: selectedModes(),
		}),
	);

	return {
		itemType,
		setItemType,
		state: tiers,
		activeItem,
		isReorderingTiers,
		isPlacingFromPool,
		handleDragStart,
		handleDragOver,
		handleDragEnd,
		handleDragCancel,
		handleAddTier,
		handleAddItemToTier,
		handleRemoveTier,
		handleRenameTier,
		handleChangeTierColor,
		handleReset,
		getItemsInTier,
		availableItems,
		hideAltKits,
		setHideAltKits,
		hideAltSkins,
		setHideAltSkins,
		canAddDuplicates,
		setCanAddDuplicates,
		showTierHeaders,
		setShowTierHeaders,
		title,
		setTitle,
		selectedModes,
		setSelectedModes,
		placementMode,
		setPlacementMode: handleChangePlacementMode,
		selectedTierId,
		setSelectedTierId,
	};
}

/** `setTiers` only touches local state (drag over fires per pointer move); `persistTiersStateToParams` writes the URL. */
function useSearchParamTiersState() {
	const [stateParam, setStateParam] = useSearchParam(
		tierListMakerSearchParams,
		"state",
	);
	// starts from the URL, later URL writes come from this state
	const [tiers, setTiers] = createSeededSignal<TierListState>(() =>
		stateParam(),
	);

	return {
		tiers,
		setTiers,
		persistTiersStateToParams: setStateParam,
	};
}
