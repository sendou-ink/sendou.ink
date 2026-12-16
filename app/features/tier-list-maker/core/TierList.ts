/**
 * A tier list: its tiers top to bottom and the items placed in each, an item not placed in any tier
 * being in the pool. Its methods change the list in place, so held in a store they are called on the
 * setter's draft (`setParams((draft) => draft.state.addItem("tier-s", item))`) and only what they
 * touch notifies its readers.
 */

import { DEFAULT_TIERS } from "../tier-list-maker-constants";
import type {
	TierListItem,
	TierListMakerTier,
} from "../tier-list-maker-schemas";

const NEW_TIER_NAME = "New";
const NEW_TIER_COLOR = "#888888";
const NO_ITEMS: readonly TierListItem[] = Object.freeze([]);

/** What a tier list is made of, as it is serialized. */
export interface TierListData {
	tiers: TierListMakerTier[];
	/** Items of each tier left to right, by tier id. */
	tierItems: Record<string, TierListItem[]>;
}

export class TierList implements TierListData {
	tiers: TierListMakerTier[];
	tierItems: Record<string, TierListItem[]>;

	/** A copy of the given list; the default tiers (S, A, B, C, D, E and F) with nothing placed by default. */
	constructor(data: TierListData = { tiers: DEFAULT_TIERS, tierItems: {} }) {
		this.tiers = data.tiers.map((tier) => ({ ...tier }));
		this.tierItems = Object.fromEntries(
			Object.entries(data.tierItems).map(([tierId, items]) => [
				tierId,
				[...items],
			]),
		);
	}

	/** Whether any tier has an item placed in it. */
	hasItems() {
		return Object.values(this.tierItems).some((items) => items.length > 0);
	}

	/** Items placed in the tier, left to right. */
	itemsIn(tierId: string): readonly TierListItem[] {
		return this.tierItems[tierId] ?? NO_ITEMS;
	}

	/** Id of the tier the item is placed in, `null` if it is in the pool. */
	tierOf(item: TierListItem) {
		for (const [tierId, items] of Object.entries(this.tierItems)) {
			if (items.some((placed) => isSameItem(placed, item))) {
				return tierId;
			}
		}

		return null;
	}

	/** Appends the item to the end of the tier; nothing happens if the tier does not exist. */
	addItem(tierId: string, item: TierListItem) {
		if (!this.tiers.some((tier) => tier.id === tierId)) return;

		this.tierItems[tierId] ??= [];
		this.tierItems[tierId].push(item);
	}

	/**
	 * Moves the item into a tier, in the place of `overItem` (which moves one step on), right after it
	 * with `insertAfterOverItem`, or at the end when there is none. Taken from the pool or out of the tier it was in.
	 */
	moveItem({
		item,
		toTierId,
		overItem,
		insertAfterOverItem = false,
	}: {
		item: TierListItem;
		toTierId: string;
		overItem: TierListItem | null;
		insertAfterOverItem?: boolean;
	}) {
		this.removeItem(item);

		this.tierItems[toTierId] ??= [];
		const targetItems = this.tierItems[toTierId];
		const overIndex = overItem
			? targetItems.findIndex((placed) => isSameItem(placed, overItem))
			: -1;

		targetItems.splice(
			overIndex === -1
				? targetItems.length
				: overIndex + (insertAfterOverItem ? 1 : 0),
			0,
			item,
		);
	}

	/** Moves the item to the place of `overItem` in the same tier; nothing happens if they are in different tiers. */
	reorderItem(item: TierListItem, overItem: TierListItem) {
		const tierId = this.tierOf(item);
		if (!tierId) return;

		const items = this.tierItems[tierId];
		const oldIndex = items.findIndex((placed) => isSameItem(placed, item));
		const newIndex = items.findIndex((placed) => isSameItem(placed, overItem));
		if (newIndex === -1 || oldIndex === newIndex) return;

		moveIndex(items, oldIndex, newIndex);
	}

	/** Takes the item out of its tier, back to the pool. */
	removeItem(item: TierListItem) {
		for (const items of Object.values(this.tierItems)) {
			const index = items.findIndex((placed) => isSameItem(placed, item));
			if (index !== -1) items.splice(index, 1);
		}
	}

	/** Adds a new empty tier, named "New" and colored grey, to the bottom. */
	addTier(tierId: string) {
		this.tiers.push({ id: tierId, name: NEW_TIER_NAME, color: NEW_TIER_COLOR });
	}

	/** Deletes the tier, its items going back to the pool. */
	removeTier(tierId: string) {
		const index = this.tiers.findIndex((tier) => tier.id === tierId);
		if (index !== -1) this.tiers.splice(index, 1);

		delete this.tierItems[tierId];
	}

	/** Renames and/or recolors the tier. */
	updateTier(
		tierId: string,
		update: Partial<Pick<TierListMakerTier, "name" | "color">>,
	) {
		const tier = this.tiers.find((candidate) => candidate.id === tierId);
		if (tier) Object.assign(tier, update);
	}

	/** Moves the tier to the place of `overTierId`, shifting the tiers in between; nothing happens if either does not exist. */
	moveTier(tierId: string, overTierId: string) {
		const oldIndex = this.tiers.findIndex((tier) => tier.id === tierId);
		const newIndex = this.tiers.findIndex((tier) => tier.id === overTierId);
		if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;

		moveIndex(this.tiers, oldIndex, newIndex);
	}
}

function moveIndex<T>(array: T[], from: number, to: number) {
	const [moved] = array.splice(from, 1);
	array.splice(to, 0, moved);
}

function isSameItem(a: TierListItem, b: TierListItem) {
	return a.id === b.id && a.type === b.type && a.nth === b.nth;
}
