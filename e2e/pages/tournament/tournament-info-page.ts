import type { Page } from "@playwright/test";
import { tournamentInfoPage } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";
import { TournamentNav } from "./tournament-nav";

/** `/to/:id/info` */
export class TournamentInfoPage {
	private readonly page: Page;
	readonly nav;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.nav = new TournamentNav(page);
		this.locators = {
			headerLogo: page
				.locator("header")
				.filter({ has: page.getByRole("heading", { level: 1 }) })
				.locator("img")
				.first(),
			openInMapsLink: page.getByRole("link", { name: "Open in maps" }),
		};
	}

	async goto(tournamentId: number) {
		await navigate({ page: this.page, url: tournamentInfoPage(tournamentId) });
	}

	/** Matched on the machine-readable ISO attribute, making it timezone-agnostic. */
	startTime(date: Date) {
		return this.page.locator(`time[datetime="${date.toISOString()}"]`);
	}

	/** The name of the venue of a LAN tournament. */
	venueName(name: string) {
		return this.page.getByText(name).first();
	}
}
