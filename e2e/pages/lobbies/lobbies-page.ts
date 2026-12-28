import type { Page } from "@playwright/test";
import { lobbiesPage } from "~/utils/urls";
import {
	modalClickConfirmButton,
	navigate,
	waitForPOSTResponse,
} from "../../helpers/playwright";

export class LobbiesPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			cards: page.getByTestId("lobby-card"),
			selectedTab: page.getByRole("tab", { selected: true }),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: lobbiesPage() });
	}

	async openTab(tab: "running" | "upcoming" | "ended") {
		await this.page.getByTestId(`lobbies-${tab}-tab`).click();
	}

	card(name: string) {
		return this.locators.cards.filter({ hasText: name });
	}

	joinButton(name: string) {
		return this.card(name).getByTestId("lobby-join-button");
	}

	async join(name: string) {
		await waitForPOSTResponse(this.page, () => this.joinButton(name).click());
	}

	async leave(name: string) {
		await this.card(name).getByTestId("lobby-leave-button").click();
		await modalClickConfirmButton(this.page);
	}

	/** The weapon randomizer a card's lobby rolls weapons with, shown only when it has one. */
	weaponRandomizer(name: string) {
		return this.card(name).getByTestId("lobby-weapon-randomizer");
	}

	limitedVisibilityIcon(name: string) {
		return this.card(name).getByLabel("Limited visibility");
	}
}
