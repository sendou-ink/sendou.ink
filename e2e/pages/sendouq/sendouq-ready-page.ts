import type { Page } from "@playwright/test";
import { SENDOUQ_READY_PAGE } from "~/utils/urls";
import { navigate, submit } from "../../helpers/playwright";

export class SendouQReadyPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			countdown: page.getByTestId("ready-check-countdown"),
			readyButton: page.getByRole("button", { name: "Ready to play" }),
			/** How many of the opponents are ready, without revealing who they are. */
			opponentStatus: page.getByTestId("ready-check-opponent"),
			membersReady: page.getByTestId("member-ready"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: SENDOUQ_READY_PAGE });
	}

	confirmReady() {
		return submit(this.page, this.locators.readyButton);
	}
}
