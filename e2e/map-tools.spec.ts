import { stageIds, stagesObj } from "~/modules/in-game-lists/stage-ids";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { expect, expectNoErrorPage, test } from "./helpers/playwright";
import { MapListGeneratorPage } from "./pages/maps/map-list-generator-page";
import { MapPlannerPage } from "./pages/plans/map-planner-page";

const GENERATED_MAP_LIST_LENGTH = stageIds.length * 2;
const SPLATTERSHOT_ID: MainWeaponId = 40;

test.describe("Map List Generator", () => {
	test("generates a map list from a custom map pool", async ({ page }) => {
		const mapListPage = new MapListGeneratorPage(page);
		await mapListPage.goto();

		await mapListPage.clearMapPool();
		await expect(mapListPage.locators.createMapListButton).toBeDisabled();

		await mapListPage.toggleMode("Museum d'Alfonsino", "Splat Zones");
		await mapListPage.toggleMode("Hagglefish Market", "Splat Zones");
		await mapListPage.toggleMode("Manta Maria", "Tower Control");
		await expect(mapListPage.stageCheckbox("Manta Maria")).toBeChecked();

		await mapListPage.reloadWithPersistedPool();
		// the picker opens on the first mode that has stages
		await expect(mapListPage.stageCheckbox("Museum d'Alfonsino")).toBeChecked();

		await mapListPage.createMapList();

		const items = mapListPage.locators.generatedMapListItems;
		await expect(items).toHaveCount(GENERATED_MAP_LIST_LENGTH);
		await expect(items).toHaveText(
			Array.from(
				{ length: GENERATED_MAP_LIST_LENGTH },
				() => /^(SZ (Museum d'Alfonsino|Hagglefish Market)|TC Manta Maria)$/,
			),
		);
		await expect(
			items.filter({ hasText: "Manta Maria" }).first(),
		).toBeVisible();
	});
});

test.describe("Map Planner", () => {
	test("puts a player on a picked map and restores the plan after a reload", async ({
		page,
	}) => {
		const planner = new MapPlannerPage(page);
		await planner.goto();
		await expectNoErrorPage(page);

		await planner.pickStage(stagesObj.MUSEUM_D_ALFONSINO);
		await planner.addPlayer(0, SPLATTERSHOT_ID);

		await planner.reload();

		await expect(planner.slot(0)).not.toHaveAttribute(
			"aria-label",
			"Add player",
		);
		await expect(
			planner.locators.stagePickerButton.getByRole("img", {
				name: "Museum d'Alfonsino",
			}),
		).toBeVisible();
	});

	test("restores a downloaded plan file when it is opened", async ({
		page,
	}) => {
		const planner = new MapPlannerPage(page);
		await planner.goto();

		await planner.pickStage(stagesObj.MUSEUM_D_ALFONSINO);
		await planner.addPlayer(0, SPLATTERSHOT_ID);

		const download = await planner.downloadPlanFile();
		expect(download.suggestedFilename()).toMatch(
			/^plan-museum-d-alfonsino-[A-Z]{2}-\d{4}-\d{2}-\d{2}\.json$/,
		);

		await planner.removePlayer(0);
		await planner.openPlanFile(await download.path());

		await expect(planner.slot(0)).not.toHaveAttribute(
			"aria-label",
			"Add player",
		);
		await expect(planner.locators.notAPlanToast).toHaveCount(0);
	});

	test("shows an error when the opened file isn't a plan", async ({ page }) => {
		const planner = new MapPlannerPage(page);
		await planner.goto();
		await planner.pickStage(stagesObj.MUSEUM_D_ALFONSINO);
		await planner.addPlayer(0, SPLATTERSHOT_ID);

		await planner.openPlanFile({
			name: "plan.json",
			mimeType: "application/json",
			buffer: Buffer.from("not a plan"),
		});

		// toasts render hidden in e2e runs
		await expect(planner.locators.notAPlanToast).toBeAttached();
		await expect(planner.slot(0)).not.toHaveAttribute(
			"aria-label",
			"Add player",
		);
	});
});
