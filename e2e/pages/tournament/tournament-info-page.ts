import type { Page } from "@playwright/test";
import { isoString } from "~/utils/dates";
import { tournamentInfoPage } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";
import { TournamentNav } from "./tournament-nav";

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
	startTime(date: Temporal.Instant) {
		return this.page.locator(`time[datetime="${isoString(date)}"]`);
	}

	venueName(name: string) {
		return this.page.getByText(name).first();
	}
}
