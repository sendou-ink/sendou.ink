import type { Page } from "@playwright/test";
import { NEW_TROPHY_PAGE } from "~/utils/urls";
import {
	navigate,
	setSwitch,
	submit,
	waitForPOSTResponse,
} from "../../helpers/playwright";

/** `/trophies/new` */
export class NewTrophyPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			nameInput: page.getByLabel("Name").first(),
			modelInput: page.getByLabel("3D model state"),
			agreeToTermsButton: page.getByRole("button", {
				name: "I have read and agree",
			}),
			manageTab: page.getByRole("tab", { name: "Manage" }),
			pendingTab: page.getByRole("tab", { name: "Pending" }),
			reviewedTab: page.getByRole("tab", { name: "Reviewed" }),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: NEW_TROPHY_PAGE });
	}

	/** The submission form is behind a one-off agreement to the trophy terms. */
	agreeToTerms() {
		return this.locators.agreeToTermsButton.click();
	}

	async fillForm({
		name,
		organizationName,
		model,
	}: {
		name: string;
		organizationName: string;
		model: string;
	}) {
		await this.locators.nameInput.fill(name);

		await this.page.getByRole("button", { name: /organization/i }).click();
		await this.page
			.getByTestId("organization-search-input")
			.fill(organizationName);
		await this.page
			.getByRole("listbox")
			.getByTestId("organization-search-item")
			.first()
			.click();

		await this.locators.modelInput.fill(model);
	}

	save() {
		return submit(this.page);
	}

	async openBackfill() {
		await this.locators.manageTab.click();
		return new TrophyBackfillSection(this.page);
	}

	async openPending() {
		await this.locators.pendingTab.click();
		return new PendingTrophyList(this.page);
	}

	async openReviewed() {
		await this.locators.reviewedTab.click();
		return new PendingTrophyList(this.page);
	}
}

/** The pending/reviewed submission lists of `/trophies/new`. */
class PendingTrophyList {
	private readonly page: Page;

	constructor(page: Page) {
		this.page = page;
	}

	row(trophyName: string) {
		// the other list stays mounted in a hidden tab panel
		return this.page
			.getByRole("tabpanel")
			.getByTestId("pending-trophy")
			.filter({ hasText: trophyName });
	}

	approve(trophyName: string) {
		return waitForPOSTResponse(this.page, () =>
			this.row(trophyName).getByRole("button", { name: "Approve" }).click(),
		);
	}

	async decline(trophyName: string, reason: string) {
		await this.row(trophyName).getByRole("button", { name: "Decline" }).click();

		const dialog = this.page.getByRole("dialog");
		await dialog.locator("textarea").fill(reason);

		await waitForPOSTResponse(this.page, () =>
			dialog.getByRole("button", { name: "Decline" }).click(),
		);
	}
}

class TrophyBackfillSection {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			trophySelect: page.getByTestId("backfill-trophy-select"),
			seriesSelect: page.getByTestId("backfill-series-select"),
			awardButton: page.getByTestId("backfill-submit-button"),
		};
	}

	async selectTrophy(name: string) {
		await this.locators.trophySelect.click();
		await this.page.getByRole("option", { name, exact: true }).click();
	}

	async selectSeries(name: string) {
		await this.locators.seriesSelect.click();
		await this.page.getByRole("option", { name, exact: true }).click();
	}

	tournament(name: string) {
		return this.page
			.getByTestId("backfill-tournament")
			.filter({ hasText: name });
	}

	/** Picks the tournament as one whose winners get the trophy. */
	includeTournament(name: string) {
		return setSwitch(
			this.tournament(name).getByRole("switch", { name, exact: true }),
			true,
		);
	}

	/** Every winner of an included tournament gets the trophy unless left out. */
	excludeWinner({
		tournamentName,
		username,
	}: {
		tournamentName: string;
		username: string;
	}) {
		return setSwitch(
			this.tournament(tournamentName).getByRole("switch", {
				name: username,
				exact: true,
			}),
			false,
		);
	}

	async award() {
		await this.locators.awardButton.click();
		await waitForPOSTResponse(this.page, () =>
			this.page.getByTestId("confirm-button").click(),
		);
	}
}
