import type { Page } from "@playwright/test";
import { tournamentStationsDisplayPage } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";

/** `/to/:id/stations/display` — the LAN station display screen. */
export class TournamentStationsDisplayPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			waiting: page.getByTestId("display-waiting"),
			waitingMore: page.getByTestId("display-waiting-more"),
			lastUpdated: page.getByTestId("display-last-updated"),
			noStationsNotice: page.getByText("This tournament has no stations."),
		};
	}

	async goto(tournamentId: number) {
		await navigate({
			page: this.page,
			url: tournamentStationsDisplayPage(tournamentId),
		});
	}

	station(stationId: number) {
		return this.page.getByTestId(`display-station-${stationId}`);
	}

	now(stationId: number) {
		return this.page.getByTestId(`display-station-${stationId}-now`);
	}

	next(stationId: number) {
		return this.page.getByTestId(`display-station-${stationId}-next`);
	}

	/** How many waiting matches are listed and how many more the last cell counts. Read once: poll it (`expect.poll`) to assert on it. */
	waitingCounts() {
		return this.locators.waiting.evaluate((section) => ({
			shown: section.querySelectorAll('[data-testid="display-waiting-match"]')
				.length,
			hidden: Number(
				section
					.querySelector('[data-testid="display-waiting-more"]')
					?.textContent?.match(/\d+/)?.[0] ?? 0,
			),
		}));
	}
}
