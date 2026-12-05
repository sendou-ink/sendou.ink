import type { Page } from "@playwright/test";
import { tournamentPage } from "~/utils/urls";
import { expect, navigate } from "../../helpers/playwright";
import { TournamentNav } from "./tournament-nav";
import { TournamentRegisterPage } from "./tournament-register-page";

export class TournamentPage {
	private readonly page: Page;
	readonly nav;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.nav = new TournamentNav(page);
		this.locators = {
			registerCta: page.getByTestId("register-cta"),
			estimatedEnd: page.getByTestId("estimated-end"),
		};
	}

	async goto(tournamentId: number) {
		await navigate({ page: this.page, url: tournamentPage(tournamentId) });
	}

	/** The id of the tournament the viewer landed on, e.g. by saving the tournament creation form. */
	async landedTournamentId() {
		await expect(this.page).toHaveURL(/\/to\/\d+/);

		return Number(new URL(this.page.url()).pathname.match(/^\/to\/(\d+)/)?.[1]);
	}

	heading(name: string) {
		return this.page.getByRole("heading", { level: 1, name });
	}

	nameHeading(name: string) {
		return this.page.getByRole("heading", { level: 1, name });
	}

	async register() {
		await this.locators.registerCta.click();
		return new TournamentRegisterPage(this.page);
	}
}
