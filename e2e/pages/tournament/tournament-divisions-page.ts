import type { Page } from "@playwright/test";
import { tournamentDivisionsPage } from "~/utils/urls";
import {
	expect,
	navigate,
	waitForNavigationRendered,
} from "../../helpers/playwright";
import {
	LINK_NAVIGATION_TIMEOUT_MS,
	TournamentBracketsPage,
} from "./tournament-brackets-page";

/** `/to/:id/divisions` — a league's divisions, each linking to its brackets. */
export class TournamentDivisionsPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			divisionLinks: page.getByTestId("division-link"),
		};
	}

	async goto(tournamentId: number) {
		await navigate({
			page: this.page,
			url: tournamentDivisionsPage(tournamentId),
		});
	}

	divisionLink(name: string) {
		return this.locators.divisionLinks.filter({ hasText: name });
	}

	/** Follows a division's link to its bracket. */
	async openDivision(name: string) {
		await this.divisionLink(name).click();
		await expect(this.page).toHaveURL(/\/brackets\?/, {
			timeout: LINK_NAVIGATION_TIMEOUT_MS,
		});
		await waitForNavigationRendered(this.page);
		return new TournamentBracketsPage(this.page);
	}
}
