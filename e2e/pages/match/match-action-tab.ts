import type { Page } from "@playwright/test";
import {
	expect,
	selectWeapon,
	waitForPOSTResponse,
} from "../../helpers/playwright";

/** Whom a map is reported won by: the first (1, alpha) or second (2, bravo) team listed, or the viewer's own. */
export type MapWinner = 1 | 2 | "own";

/**
 * The Action tab the match pages of a tournament, SendouQ, a lobby and a scrim share: picking and
 * reporting the winner of the map being played, and the weapon reporter under it.
 */
export class MatchActionTab {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			winnerRadios: page.locator('[data-testid^="winner-radio-"]'),
			selectedWinner: page.locator(
				'[data-testid^="winner-radio-"][data-selected="true"]',
			),
			reportScoreButton: page.getByTestId("report-score-button"),
			confirmSetEndButton: page.getByTestId("confirm-set-end-button"),
			reportWeaponsButton: page.getByTestId("expand-secondary-action-button"),
			weaponSelect: page.getByTestId("weapon-select"),
			submitWeaponButton: page.getByTestId("submit-weapon-button"),
			undoWeaponButton: page.getByRole("button", { name: "Undo weapon" }),
		};
	}

	/** The option reporting the map as won by `winner`. */
	winnerRadio(winner: MapWinner) {
		return winner === "own"
			? this.locators.winnerRadios.filter({ hasText: "My team" })
			: this.page.getByTestId(`winner-radio-${winner}`);
	}

	/** Reports the winner of the current map, one that doesn't decide the set, and waits for the next map. */
	async reportMapWinner(winner: MapWinner) {
		await this.selectWinner(winner);
		await waitForPOSTResponse(this.page, () =>
			this.locators.reportScoreButton.click(),
		);
		// the POST is followed by the loader revalidation that swaps the next map in, remounting the
		// tab; a click landing on the tab about to unmount is lost with it
		await expect(this.locators.selectedWinner).toHaveCount(0);
	}

	/** Reports the map that wins the set for `winner`, through the confirmation screen it asks for. */
	async reportSetEndingMap(winner: MapWinner) {
		await this.selectWinner(winner);
		await this.locators.reportScoreButton.click();
		await waitForPOSTResponse(this.page, () =>
			this.locators.confirmSetEndButton.click(),
		);
	}

	/** Reports `winner` as the winner of every map until that decides the set. */
	async reportSweep(winner: MapWinner, mapsToWin: number) {
		for (let i = 0; i < mapsToWin - 1; i++) {
			await this.reportMapWinner(winner);
		}
		await this.reportSetEndingMap(winner);
	}

	/** Reports the weapon the viewer played on the earliest map they have none reported for. */
	async reportWeapon(name: string) {
		await this.expandWeaponReporter();
		await selectWeapon({ page: this.page, name });
		await waitForPOSTResponse(this.page, () =>
			this.locators.submitWeaponButton.click(),
		);
	}

	/** Opens the weapon reporter, which the viewer's preference may have open already. */
	async expandWeaponReporter() {
		// whichever of the two shows tells its state, a click on an open reporter's toggle would close it
		await expect(
			this.locators.reportWeaponsButton.or(this.locators.weaponSelect),
		).toBeVisible();
		if (await this.locators.weaponSelect.isVisible()) return;

		// opening saves the preference, awaited so that the tab remounting on the next report doesn't read the old one
		await waitForPOSTResponse(this.page, () =>
			this.locators.reportWeaponsButton.click(),
		);
	}

	private async selectWinner(winner: MapWinner) {
		// the previous map's winner stays selected until the next map is swapped in, see reportMapWinner
		await expect(this.locators.selectedWinner).toHaveCount(0);

		const radio = this.winnerRadio(winner);
		await radio.click();
		await expect(radio).toHaveAttribute("data-selected", "true");
	}
}
