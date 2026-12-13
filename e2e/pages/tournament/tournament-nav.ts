import type { Page } from "@playwright/test";
import { clickNavTab } from "../../helpers/playwright";
import { TournamentAdminPage } from "./tournament-admin-page";
import { TournamentBracketsPage } from "./tournament-brackets-page";
import { TournamentResultsPage } from "./tournament-results-page";

/** Tabs shared by every tournament page, some of which collapse into a "More" menu. */
export class TournamentNav {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			teamsTab: page.locator('[data-testid="teams-tab"]:visible'),
			registerTab: page.locator('[data-testid="register-tab"]:visible'),
			/** What tells the organizers that helpdesk requests wait: the count on the helpdesk tab, or the dot on "More" while the tab is collapsed into it. */
			helpdeskWaitingIndicator: page
				.locator('[data-testid="helpdesk-tab"]:visible', { hasText: /\(\d+\)/ })
				.or(page.getByTestId("tournament-nav-more-dot"))
				.first(),
			logo: page
				.getByRole("navigation", { name: "Tournament navigation" })
				.locator("img")
				.first(),
		};
	}

	async openBrackets() {
		await clickNavTab(this.page, "brackets-tab");
		return new TournamentBracketsPage(this.page);
	}

	async openAdmin() {
		await clickNavTab(this.page, "admin-tab");
		return new TournamentAdminPage(this.page);
	}

	/** Opens the broadcast tab, which leads on to the dashboard of a cast channel. */
	openBroadcast() {
		return clickNavTab(this.page, "broadcast-tab");
	}

	async openResults() {
		await clickNavTab(this.page, "results-tab");
		return new TournamentResultsPage(this.page);
	}
}
