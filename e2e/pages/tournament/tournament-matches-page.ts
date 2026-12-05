import type { Page } from "@playwright/test";
import { tournamentMatchesPage } from "~/utils/urls";
import { expect, navigate } from "../../helpers/playwright";

/** `/to/:id/matches` — a league's sets by whether they have a time agreed on and whether they are played. */
export class TournamentMatchesPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			scheduledSets: page.getByTestId("scheduled-sets"),
			pastSets: page.getByTestId("past-sets"),
		};
	}

	async goto(tournamentId: number) {
		await navigate({
			page: this.page,
			url: tournamentMatchesPage(tournamentId),
		});
	}

	/** The row of an unplayed set with a time. */
	scheduledSet(matchId: number) {
		return this.locators.scheduledSets.getByTestId(`set-row-${matchId}`);
	}

	/** The row of a played set, on the past tab. */
	pastSet(matchId: number) {
		return this.locators.pastSets.getByTestId(`set-row-${matchId}`);
	}

	async openPastTab() {
		const tab = this.page.getByTestId("matches-tab-past");
		await tab.click();
		await expect(tab).toHaveAttribute("aria-selected", "true");
	}
}
