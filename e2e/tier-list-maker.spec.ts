import * as DragIds from "~/features/tier-list-maker/core/DragIds";
import * as TierList from "~/features/tier-list-maker/core/TierList";
import { mainWeaponIds } from "~/modules/in-game-lists/weapon-ids";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import { TierListMakerPage } from "./pages/tier-list-maker/tier-list-maker-page";

const SPLATTERSHOT = "main-weapon:40";
const SPLATTERSHOT_COPY = "main-weapon:40:1";
const SPLAT_ROLLER = "main-weapon:1010";
const TENTATEK_SPLATTERSHOT = "main-weapon:41";
const HERO_SHOT_REPLICA = "main-weapon:45";
const SCORCH_GORGE = "stage:0";
const SCORCH_GORGE_SPLAT_ZONES = "stage-mode:0-SZ";
const SCORCH_GORGE_TURF_WAR = "stage-mode:0-TW";

const DEFAULT_TIER_IDS = [
	"tier-s",
	"tier-a",
	"tier-b",
	"tier-c",
	"tier-d",
	"tier-e",
	"tier-f",
];
const TIER_IDS_WITH_S_THIRD = [
	"tier-a",
	"tier-b",
	"tier-s",
	"tier-c",
	"tier-d",
	"tier-e",
	"tier-f",
];

test.describe("Tier list maker", () => {
	/**
	 * Items are dragged from the pool next to the tiers into a tier, within it and back to the pool.
	 * In click to place mode clicking an item of the pool instead adds it to the end of the selected
	 * tier, the top one to begin with. Items of every type (main weapons, stages…) can share one list.
	 */
	test.describe("Placing items", () => {
		test("an item dragged into a tier leaves the pool", async ({ page }) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();

			await tierList.dragItemToTier(SPLATTERSHOT, "tier-a");

			await expect
				.poll(() => tierList.tierItemIds("tier-a"))
				.toEqual([SPLATTERSHOT]);
			await isNotVisible(tierList.poolItem(SPLATTERSHOT));
		});

		test("an item dragged back to the pool is taken out of its tier", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo(withItems({ "tier-s": [SPLATTERSHOT] }));

			await tierList.dragItemToPool(SPLATTERSHOT);

			await expect(tierList.poolItem(SPLATTERSHOT)).toBeVisible();
			await expect(tierList.locators.placedItems).toHaveCount(0);
		});

		test("an item dragged onto another of its tier takes its place", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo(
				withItems({ "tier-s": [SPLATTERSHOT, SPLAT_ROLLER] }),
			);

			await tierList.dragItemOnto(SPLATTERSHOT, {
				tierId: "tier-s",
				onto: SPLAT_ROLLER,
			});

			await expect
				.poll(() => tierList.tierItemIds("tier-s"))
				.toEqual([SPLAT_ROLLER, SPLATTERSHOT]);
		});

		test("an item dropped well after the last item of a tier wrapping onto two lines is appended to it", async ({
			page,
		}) => {
			// the tier has to stay in view while dragging from the pool
			await page.setViewportSize({ width: 1280, height: 1100 });
			// a short second line leaves first line items right above the empty space after the last item
			const placedIds = mainWeaponIds
				.slice(0, 22)
				.map((id) => `main-weapon:${id}`);
			const draggedId = `main-weapon:${mainWeaponIds[22]}`;
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo(withItems({ "tier-s": placedIds }));

			const firstItemBox = await tierList
				.tierItems("tier-s")
				.first()
				.boundingBox();
			const lastItemBox = await tierList
				.tierItems("tier-s")
				.last()
				.boundingBox();
			expect(lastItemBox!.y).toBeGreaterThan(firstItemBox!.y);

			await tierList.dragItemPastLastItemOf(draggedId, "tier-s");

			await expect
				.poll(() => tierList.tierItemIds("tier-s"))
				.toEqual([...placedIds, draggedId]);
		});

		test("clicking items in click to place mode adds them to the selected tier", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();
			await tierList.setPlacementMode("click");
			await expect(tierList.locators.emptyTiersClickMode).toHaveCount(7);

			// the top tier is selected to begin with
			await tierList.clickItem(SPLATTERSHOT);

			await expect
				.poll(() => tierList.tierItemIds("tier-s"))
				.toEqual([SPLATTERSHOT]);

			await tierList.selectTier("tier-b");
			await tierList.clickItem(SPLAT_ROLLER);

			await expect
				.poll(() => tierList.tierItemIds("tier-b"))
				.toEqual([SPLAT_ROLLER]);
		});

		test("items of different types can be placed in the same list", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo(withItems({ "tier-s": [SPLATTERSHOT] }));

			await tierList.showItemType("stage");
			await tierList.dragItemToTier(SCORCH_GORGE, "tier-a");

			await expect
				.poll(() => tierList.tierItemIds("tier-s"))
				.toEqual([SPLATTERSHOT]);
			await expect
				.poll(() => tierList.tierItemIds("tier-a"))
				.toEqual([SCORCH_GORGE]);
		});
	});

	/**
	 * The pool leaves out the items already placed, unless "Allow duplicates" is turned on: then a
	 * placed item is offered again as a new copy. Alt kits and alt skins can be hidden from the main
	 * weapons, and the Stage + Modes pool only offers the modes switched on, the ranked modes to begin
	 * with. Searching narrows the pool down to the items whose name has the text.
	 */
	test.describe("Item pool", () => {
		test("with duplicates allowed a placed item is offered again as a copy", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo(withItems({ "tier-s": [SPLATTERSHOT] }));
			await expect(tierList.poolItem(SPLAT_ROLLER)).toBeVisible();
			await isNotVisible(tierList.poolItem(SPLATTERSHOT));

			await tierList.toggle("allowDuplicates");
			await tierList.dragItemToTier(SPLATTERSHOT_COPY, "tier-a");

			await expect
				.poll(() => tierList.tierItemIds("tier-s"))
				.toEqual([SPLATTERSHOT]);
			await expect
				.poll(() => tierList.tierItemIds("tier-a"))
				.toEqual([SPLATTERSHOT_COPY]);
		});

		test("alt kits and alt skins can be hidden from the main weapons", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();

			await tierList.toggle("hideAltKits");

			await isNotVisible(tierList.poolItem(TENTATEK_SPLATTERSHOT));
			await expect(tierList.poolItem(HERO_SHOT_REPLICA)).toBeVisible();

			await tierList.toggle("hideAltSkins");

			await isNotVisible(tierList.poolItem(HERO_SHOT_REPLICA));
			await expect(tierList.poolItem(SPLATTERSHOT)).toBeVisible();
		});

		test("stage + modes are offered only for the modes switched on", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();
			await tierList.showItemType("stage-mode");

			await expect(tierList.poolItem(SCORCH_GORGE_SPLAT_ZONES)).toBeVisible();
			await isNotVisible(tierList.poolItem(SCORCH_GORGE_TURF_WAR));

			await tierList.toggleMode("Turf War");

			await expect(tierList.poolItem(SCORCH_GORGE_TURF_WAR)).toBeVisible();
		});

		test("searching narrows the pool down by item name", async ({ page }) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();

			await tierList.searchPool("tentatek");

			await expect(tierList.poolItem(TENTATEK_SPLATTERSHOT)).toBeVisible();
			await isNotVisible(tierList.poolItem(SPLAT_ROLLER));
		});
	});

	/**
	 * A tier list starts with the tiers S, A, B, C, D, E and F. Tiers are added to the bottom, renamed,
	 * recolored and deleted from the editor their label opens, its name field ready to type in, a
	 * deleted tier's items going back to the pool, and reordered by dragging their handle. The labels
	 * can be hidden, leaving only the items: the editor then opens from an edit button on the tier's row.
	 */
	test.describe("Tiers", () => {
		test("a new tier is added to the bottom", async ({ page }) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();

			await tierList.addTier();

			await expect(tierList.locators.tierRows).toHaveCount(8);
			await expect(tierList.locators.tierRows.last()).toContainText("New");
			await expect
				.poll(async () => (await tierList.tierIds()).slice(0, 7))
				.toEqual(DEFAULT_TIER_IDS);
		});

		test("a tier is renamed and recolored from its label", async ({ page }) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();

			await tierList.editTier("A");
			await expect(tierList.locators.tierName).toBeFocused();
			await tierList.renameTier("Great");
			await tierList.pickTierColor("#4169e1");
			await page.keyboard.press("Escape");

			await expect(tierList.tierLabel("Great")).toHaveCSS(
				"background-color",
				"rgb(65, 105, 225)",
			);
			await isNotVisible(tierList.tierLabel("A"));
		});

		test("deleting a tier puts its items back in the pool", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo(withItems({ "tier-s": [SPLATTERSHOT] }));

			await tierList.editTier("S");
			await tierList.deleteTier();

			await expect
				.poll(() => tierList.tierIds())
				.toEqual(DEFAULT_TIER_IDS.slice(1));
			await expect(tierList.poolItem(SPLATTERSHOT)).toBeVisible();
		});

		test("tiers are reordered by dragging their handle", async ({ page }) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();

			await tierList.dragTier({ from: 0, to: 2 });

			await expect
				.poll(() => tierList.tierIds())
				.toEqual(TIER_IDS_WITH_S_THIRD);
		});

		test("hiding the tier headers leaves only the items", async ({ page }) => {
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo(withItems({ "tier-s": [SPLATTERSHOT] }));

			await tierList.toggle("showTierHeaders");

			await isNotVisible(tierList.tierLabel("S"));
			await expect
				.poll(() => tierList.tierItemIds("tier-s"))
				.toEqual([SPLATTERSHOT]);
		});

		test("a tier can still be edited with the tier headers hidden", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();
			await tierList.toggle("showTierHeaders");

			await tierList.editTierWithoutHeader("tier-a");
			await tierList.renameTier("Great");
			await page.keyboard.press("Escape");
			await tierList.toggle("showTierHeaders");

			await expect(tierList.tierLabel("Great")).toBeVisible();
		});
	});

	/**
	 * The whole tier list (tiers, items, title and the pool's settings) lives in the page's URL, so a
	 * reload or a shared link brings it back; the placement mode is remembered on the device instead.
	 * Resetting brings back the default tiers with nothing placed. The exported image shows the title
	 * and, for a logged in user, their name, with a QR code linking back to the list.
	 */
	test.describe("Saving and sharing", () => {
		test("the tier list is restored after a reload", async ({ page }) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();
			await tierList.dragItemToTier(SPLATTERSHOT, "tier-a");
			await tierList.dragTier({ from: 0, to: 2 });

			await tierList.reload();

			await expect
				.poll(() => tierList.tierIds())
				.toEqual(TIER_IDS_WITH_S_THIRD);
			await expect
				.poll(() => tierList.tierItemIds("tier-a"))
				.toEqual([SPLATTERSHOT]);
		});

		test("the placement mode is remembered across visits", async ({ page }) => {
			const tierList = new TierListMakerPage(page);
			await tierList.goto();
			await tierList.setPlacementMode("click");

			await tierList.goto();

			await expect(tierList.locators.emptyTiersClickMode).toHaveCount(7);
		});

		test("resetting brings back the default tiers with nothing placed", async ({
			page,
		}) => {
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo({
				tiers: [{ id: "tier-great", name: "Great", color: "#4169e1" }],
				tierItems: new Map([["tier-great", [item(SPLATTERSHOT)]]]),
			});

			await tierList.reset();

			await expect.poll(() => tierList.tierIds()).toEqual(DEFAULT_TIER_IDS);
			await expect(tierList.locators.emptyTiersDragMode).toHaveCount(7);
		});

		test("the export dialog previews the image with its title and who made it", async ({
			page,
		}) => {
			await impersonate(page);
			const tierList = new TierListMakerPage(page);
			await tierList.openLinkTo(withItems({ "tier-s": [SPLATTERSHOT] }));

			await tierList.openExportDialog();
			await tierList.setExportTitle("Shooters ranked");

			await expect(tierList.exportDialogText("Shooters ranked")).toBeVisible();
			await expect(tierList.exportDialogText("Made by")).toBeVisible();
			await expect(tierList.exportDialogText("Sendou")).toBeVisible();
		});
	});
});

/** The default tiers with the given items (drag ids like `main-weapon:40`) placed in them. */
function withItems(tierItems: Record<string, string[]>) {
	let state = TierList.empty();
	for (const [tierId, itemIds] of Object.entries(tierItems)) {
		for (const itemId of itemIds) {
			state = TierList.addItem(state, tierId, item(itemId));
		}
	}

	return state;
}

function item(itemId: string) {
	const parsed = DragIds.parseItemId(itemId);
	if (!parsed) throw new Error(`Not an item id: ${itemId}`);

	return parsed;
}
