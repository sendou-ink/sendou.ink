import type { Page } from "@playwright/test";

/** The dialog a trophy opens into wherever trophies are displayed: its wins and a link to its page. */
export class TrophyDialog {
	readonly locators;

	constructor(page: Page) {
		const dialog = page.getByRole("dialog");

		this.locators = {
			dialog,
			viewTrophyPageLink: dialog.getByText("View trophy page"),
			placementRows: dialog.getByTestId("trophy-placement"),
		};
	}

	/** The link to a tournament the trophy was won in. */
	tournamentLink(tournamentId: number) {
		return this.locators.dialog.locator(`a[href^='/to/${tournamentId}']`);
	}
}
