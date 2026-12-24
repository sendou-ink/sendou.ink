import { createMemo, createSignal, snapshot } from "solid-js";
import * as v from "valibot";
import { usePersistedState } from "~/modules/persisted-state/hooks";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { useSearchParamsStore } from "~/modules/search-params/hooks";
import * as DragIds from "../core/DragIds";
import * as ItemPool from "../core/ItemPool";
import { TierList } from "../core/TierList";
import type { TierListItem } from "../tier-list-maker-schemas";
import { tierListMakerSearchParams } from "../tier-list-maker-search-params";

export type TierListPlacementMode = "track" | "click";

const placementModePersisted = PersistedState.define({
	key: "tier-list-maker__placement-mode",
	storage: "local",
	schema: v.picklist(["track", "click"]),
	default: "track" as TierListPlacementMode,
});

/**
 * The tier list maker's state. What the URL records (the list, its title and the pool's settings) is
 * the `params` store, changed through `setParams` which also writes it to the URL. The drag handlers
 * take the ids of what is dragged and what it is over (the drag and drop of `tier-list-maker-dnd`
 * calls them as dnd-kit called the React ones).
 */
export function useTierList() {
	const [params, setParams] = useSearchParamsStore(tierListMakerSearchParams);
	const [activeItem, setActiveItem] = createSignal<TierListItem | null>(null);
	const [isReorderingTiers, setIsReorderingTiers] = createSignal(false);
	const [isPlacingFromPool, setIsPlacingFromPool] = createSignal(false);
	let listBeforeDrag: TierList | null = null;

	const [placementMode, setPlacementMode] = usePersistedState(
		placementModePersisted,
	);
	// `undefined` until a tier is picked, the top tier being selected in click mode until then
	const [pickedTierId, setPickedTierId] = createSignal<
		string | null | undefined
	>(undefined);
	const selectedTierId = () => {
		const picked = pickedTierId();
		if (picked !== undefined) return picked;

		return placementMode() === "click"
			? (params.state.tiers[0]?.id ?? null)
			: null;
	};

	const handleChangePlacementMode = (mode: TierListPlacementMode) => {
		setPlacementMode(mode);
		setPickedTierId(undefined);
	};

	const handleDragStart = (activeId: string) => {
		listBeforeDrag = snapshot(params.state);
		const isTierDrag = DragIds.tierIdFromSortableId(activeId) !== null;
		setIsReorderingTiers(isTierDrag);
		if (isTierDrag) return;

		const item = DragIds.parseItemId(activeId);
		if (item) {
			setActiveItem(item);
			setIsPlacingFromPool(params.state.tierOf(item) === null);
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
				? params.state.tierOf(overItem)
				: null;

		// same-tier reordering is in handleDragEnd; here it would ping-pong render → dragOver
		if (!overTierId || params.state.tierOf(draggedItem) === overTierId) {
			return;
		}

		// the URL is written when the drag ends
		setParams(
			(draft) => {
				draft.state.moveItem({
					item: draggedItem,
					toTierId: overTierId,
					overItem,
					insertAfterOverItem,
				});
			},
			{ writeUrl: false },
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
		const overTierId = overId ? DragIds.tierIdFromSortableId(overId) : null;
		const item = DragIds.parseItemId(activeId);
		const overItem = overId ? DragIds.parseItemId(overId) : null;

		// the default selection is the top tier, which this may change
		if (draggedTierId) setPickedTierId(selectedTierId());

		setParams((draft) => {
			if (draggedTierId) {
				if (overTierId) draft.state.moveTier(draggedTierId, overTierId);
				return;
			}

			// dropped outside: where drag over left it
			if (!overId || !item) return;

			const isDroppedInPool =
				overId === DragIds.POOL_ID ||
				(overItem && !draft.state.tierOf(overItem));

			if (isDroppedInPool) {
				draft.state.removeItem(item);
			} else if (overItem) {
				draft.state.reorderItem(item, overItem);
			}
		});
	};

	const handleDragCancel = () => {
		const restored = listBeforeDrag;
		if (restored) {
			setParams((draft) => {
				draft.state = restored;
			});
		}
		setActiveItem(null);
		setIsReorderingTiers(false);
		setIsPlacingFromPool(false);
	};

	const handleAddItemToTier = (item: TierListItem, tierId: string) => {
		setParams((draft) => draft.state.addItem(tierId, item));
	};

	const handleAddTier = () => {
		setParams((draft) => draft.state.addTier(`tier-${Date.now()}`));
	};

	const handleRemoveTier = (tierId: string) => {
		if (selectedTierId() === tierId) {
			setPickedTierId(null);
		}

		setParams((draft) => draft.state.removeTier(tierId));
	};

	const handleRenameTier = (tierId: string, name: string) => {
		setParams((draft) => draft.state.updateTier(tierId, { name }));
	};

	const handleChangeTierColor = (tierId: string, color: string) => {
		setParams((draft) => draft.state.updateTier(tierId, { color }));
	};

	const handleReset = () => {
		setParams((draft) => {
			draft.state = new TierList();
		});
		setPickedTierId(undefined);
	};

	const availableItems = createMemo(() =>
		ItemPool.items({
			state: params.state,
			type: params.type,
			canAddDuplicates: params.canAddDuplicates,
			hideAltKits: params.hideAltKits,
			hideAltSkins: params.hideAltSkins,
			modes: params.modes,
		}),
	);

	return {
		params,
		setParams,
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
		availableItems,
		placementMode,
		setPlacementMode: handleChangePlacementMode,
		selectedTierId,
		setSelectedTierId: (tierId: string) => setPickedTierId(tierId),
	};
}
