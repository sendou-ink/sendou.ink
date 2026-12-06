import type { Page } from "@playwright/test";
import type { MainWeaponId, StageId } from "~/modules/in-game-lists/types";
import { PLANNER_URL } from "~/utils/urls";
import { expect, expectIsHydrated, navigate } from "../../helpers/playwright";

/** `/plans`, the map planner */
export class MapPlannerPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			canvas: page.getByTestId("plan-canvas"),
			stagePickerButton: page.getByTestId("plan-stage-picker-button"),
			fileMenuButton: page.getByTestId("plan-file-menu-button"),
			notAPlanToast: page.getByText("This file isn't a plan"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: PLANNER_URL });
	}

	slot(slot: number) {
		return this.page.getByTestId(`plan-slot-${slot}`);
	}

	/** The picked map's image on the stage picker button. */
	pickedStageImage(stageName: string) {
		return this.locators.stagePickerButton.getByRole("img", {
			name: stageName,
		});
	}

	/** Picks the map to plan on in the stage picker. */
	async pickStage(stageId: StageId) {
		await this.page.getByTestId(`plan-stage-${stageId}`).click();
		await expect(this.locators.canvas).toBeVisible();
	}

	/** Gives the player of an empty slot their weapon. */
	async addPlayer(slot: number, weaponId: MainWeaponId) {
		await this.slot(slot).click();
		await this.page.getByTestId(`plan-weapon-${weaponId}`).click();
		await expect(this.slot(slot)).not.toHaveAttribute(
			"aria-label",
			"Add player",
		);
	}

	/** Takes the player out of their slot. */
	async removePlayer(slot: number) {
		await this.page.getByTestId(`plan-slot-${slot}-remove`).click();
		await expect(this.slot(slot)).toHaveAttribute("aria-label", "Add player");
	}

	/** Reloads the page, the plan saving itself as the page goes. */
	async reload() {
		await this.page.reload();
		await expectIsHydrated(this.page);
		await expect(this.locators.canvas).toBeVisible();
	}

	/** Downloads the plan as a file from the file menu. */
	async downloadPlanFile() {
		await this.locators.fileMenuButton.click();
		const downloadPromise = this.page.waitForEvent("download");
		await this.page.getByTestId("plan-download-file").click();
		return downloadPromise;
	}

	/** Opens a plan file from the file menu. */
	async openPlanFile(
		file: string | { name: string; mimeType: string; buffer: Buffer },
	) {
		await this.locators.fileMenuButton.click();
		const fileChooserPromise = this.page.waitForEvent("filechooser");
		await this.page.getByTestId("plan-open-file").click();
		const fileChooser = await fileChooserPromise;
		await fileChooser.setFiles(file);
	}
}
