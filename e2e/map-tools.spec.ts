import { stagesObj } from "~/modules/in-game-lists/stage-ids";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { expect, expectNoErrorPage, test } from "./helpers/playwright";
import { MapPlannerPage } from "./pages/plans/map-planner-page";

const SPLATTERSHOT_ID: MainWeaponId = 40;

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
		await expect(planner.pickedStageImage("Museum d'Alfonsino")).toBeVisible();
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
