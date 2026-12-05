import type { Page } from "@playwright/test";
import type { TierListState } from "~/features/tier-list-maker/tier-list-maker-schemas";
import { tierListMakerSearchParams } from "~/features/tier-list-maker/tier-list-maker-search-params";
import { TIER_LIST_MAKER_URL } from "~/utils/urls";
import {
	dragAndDrop,
	expect,
	expectIsHydrated,
	navigate,
	waitForDropToSettle,
} from "../../helpers/playwright";

type ItemType =
	| "main-weapon"
	| "sub-weapon"
	| "special-weapon"
	| "stage"
	| "mode"
	| "stage-mode"
	| "ability";

type Toggle =
	| "allowDuplicates"
	| "showTierHeaders"
	| "hideAltKits"
	| "hideAltSkins";

const ITEM_TYPE_NAMES: Record<ItemType, string> = {
	"main-weapon": "Main Weapons",
	"sub-weapon": "Sub Weapons",
	"special-weapon": "Special Weapons",
	stage: "Stages",
	mode: "Modes",
	"stage-mode": "Stage + Modes",
	ability: "Abilities",
};

const TOGGLE_NAMES: Record<Toggle, string> = {
	allowDuplicates: "Allow duplicates",
	showTierHeaders: "Show tier headers",
	hideAltKits: "Hide alt kits",
	hideAltSkins: "Hide alt skins",
};

/** The tier list maker page `/tier-list-maker`. Items are addressed by their drag id (`main-weapon:40`), tiers by their id (`tier-s`). */
export class TierListMakerPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		const tierRows = page.locator("[data-tier-id]");
		this.locators = {
			pool: page.getByTestId("item-pool"),
			poolPane: page.getByRole("region", { name: "Items" }),
			tierRows,
			/** The items placed in any tier. */
			placedItems: tierRows.locator("[data-item-id]"),
			itemTypeSelect: page.getByRole("button", { name: "Item type" }),
			emptyTiersDragMode: page.getByText("Drop items here"),
			emptyTiersClickMode: page.getByText("Click items to add here"),
			tierDragHandles: page.getByRole("button", { name: "Reorder tier" }),
			addTierButton: page.getByRole("button", { name: "Add tier" }),
			tierEditor: page.getByRole("dialog").filter({ hasText: "Editing tier" }),
			tierName: page.getByRole("textbox", { name: "Tier name" }),
			exportDialog: page.getByRole("dialog").filter({
				has: page.getByRole("button", { name: "Download" }),
			}),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: TIER_LIST_MAKER_URL });
	}

	/** Opens the link of a tier list, which carries the whole list in its `state` search param. */
	async openLinkTo(state: TierListState) {
		await navigate({
			page: this.page,
			url: tierListMakerSearchParams.href(TIER_LIST_MAKER_URL, { state }),
		});
	}

	/** The tier list state lives in the url, so a reload restores it. */
	async reload() {
		await this.page.reload();
		await expectIsHydrated(this.page);
	}

	poolItem(itemId: string) {
		return this.locators.pool.locator(`[data-item-id="${itemId}"]`);
	}

	/** Items placed in the tier, left to right. */
	tierItems(tierId: string) {
		return this.tier(tierId).locator("[data-item-id]");
	}

	/** The label of the tier with the given name, showing its name and color. */
	tierLabel(name: string) {
		return this.locators.tierRows.getByRole("button", { name, exact: true });
	}

	/** Ids of the items placed in the tier, left to right. A single read: poll it when asserting. */
	async tierItemIds(tierId: string) {
		return this.tierItems(tierId).evaluateAll((items) =>
			items.map((item) => (item as HTMLElement).dataset.itemId),
		);
	}

	/** Ids of the tier rows, top to bottom. A single read: poll it when asserting. */
	async tierIds() {
		return this.locators.tierRows.evaluateAll((rows) =>
			rows.map((row) => (row as HTMLElement).dataset.tierId),
		);
	}

	/** Picks the type of items the pool offers. */
	async showItemType(type: ItemType) {
		await this.locators.itemTypeSelect.click();
		await this.page
			.getByRole("option", { name: ITEM_TYPE_NAMES[type], exact: true })
			.click();
		await expect(this.locators.itemTypeSelect).toContainText(
			ITEM_TYPE_NAMES[type],
		);
	}

	/** The chips of the pool pane show only their icon when the pane is narrow, the name staying in the label. */
	async setPlacementMode(mode: "drag" | "click") {
		await this.locators.poolPane
			.locator("label")
			.filter({ hasText: mode === "drag" ? "Drag & drop" : "Click to place" })
			.click();
	}

	async toggle(name: Toggle) {
		await this.page.getByText(TOGGLE_NAMES[name]).click();
	}

	/** Toggles a mode of the Stage + Modes pool, its chip showing the short name ("TW") and named by the full one ("Turf War"). */
	async toggleMode(modeName: string) {
		await this.locators.poolPane
			.getByRole("button", { name: modeName, exact: true })
			.click();
	}

	/** Types into the search of the pool, which narrows the items down by name. */
	async searchPool(text: string) {
		await this.locators.poolPane.getByRole("searchbox").fill(text);
	}

	/** Drags an item of the pool into the tier. */
	async dragItemToTier(itemId: string, tierId: string) {
		await dragAndDrop(this.page, {
			from: this.poolItem(itemId),
			to: this.tier(tierId),
		});
	}

	/** Drags an item placed in a tier onto another item of the same tier, taking its place. */
	async dragItemOnto(
		itemId: string,
		{ tierId, onto }: { tierId: string; onto: string },
	) {
		await dragAndDrop(this.page, {
			from: this.tier(tierId).locator(`[data-item-id="${itemId}"]`),
			to: this.tier(tierId).locator(`[data-item-id="${onto}"]`),
		});
	}

	/**
	 * Drags an item placed in a tier back to the pool. On its way the item passes over other tiers,
	 * each taking it in, so it is only let go once the pool shows as the drop target.
	 */
	async dragItemToPool(itemId: string) {
		await this.locators.placedItems
			.and(this.page.locator(`[data-item-id="${itemId}"]`))
			.hover();
		await this.page.mouse.down();

		const poolBox = await this.locators.pool.boundingBox();
		if (!poolBox) throw new Error("The pool has no bounding box");
		await this.page.mouse.move(
			poolBox.x + poolBox.width / 2,
			poolBox.y + poolBox.height / 2,
			{ steps: 10 },
		);
		await expect(this.locators.poolPane).toHaveAttribute(
			"data-drag-over",
			"true",
		);
		await this.page.mouse.up();

		await waitForDropToSettle(this.page);
	}

	async dragTier({ from, to }: { from: number; to: number }) {
		const handles = this.locators.tierDragHandles;

		await dragAndDrop(this.page, {
			from: handles.nth(from),
			to: handles.nth(to),
		});
	}

	/** Drops a pool item into the empty space a few slots right of the tier's last item. */
	async dragItemPastLastItemOf(itemId: string, tierId: string) {
		await dragAndDrop(this.page, {
			from: this.poolItem(itemId),
			to: this.tierItems(tierId).last(),
			at: (box) => ({ x: box.width * 4, y: box.height / 2 }),
		});
	}

	/** In click to place mode, clicks an item of the pool to add it to the selected tier. */
	async clickItem(itemId: string) {
		await this.poolItem(itemId).click();
	}

	/** In click to place mode, selects the tier the clicked items go to. */
	async selectTier(tierId: string) {
		await this.tier(tierId).getByText("Click items to add here").click();
	}

	async addTier() {
		await this.locators.addTierButton.click();
	}

	/** With the tier headers hidden, opens the editor of the tier from the edit button of its row. */
	async editTierWithoutHeader(tierId: string) {
		await this.tier(tierId).getByRole("button", { name: "Edit" }).click();
		await expect(this.locators.tierEditor).toBeVisible();
	}

	/** Opens the editor of the tier with the given name by clicking its label. */
	async editTier(name: string) {
		await this.tierLabel(name).click();
		await expect(this.locators.tierEditor).toBeVisible();
	}

	/** In the open tier editor, types a new name for the tier. */
	async renameTier(name: string) {
		await this.locators.tierName.fill(name);
	}

	/** In the open tier editor, picks one of the preset colors. */
	async pickTierColor(hex: string) {
		await this.locators.tierEditor.getByRole("button", { name: hex }).click();
	}

	/** In the open tier editor, deletes the tier. */
	async deleteTier() {
		await this.locators.tierEditor
			.getByRole("button", { name: "Delete" })
			.click();
	}

	/** Resets the tier list, confirming it in the popover. */
	async reset() {
		await this.page.getByRole("button", { name: "Reset" }).click();
		await this.page
			.getByRole("dialog")
			.getByRole("button", { name: "Reset" })
			.click();
	}

	async openExportDialog() {
		await this.page.getByRole("button", { name: "Export image" }).click();
		await expect(this.locators.exportDialog).toBeVisible();
	}

	/** In the open export dialog, types the title shown on the image. */
	async setExportTitle(title: string) {
		await this.locators.exportDialog
			.getByRole("textbox", { name: "Title" })
			.fill(title);
	}

	exportDialogText(content: string) {
		return this.locators.exportDialog.getByText(content, { exact: true });
	}

	private tier(tierId: string) {
		return this.page.locator(`[data-tier-id="${tierId}"]`);
	}
}
