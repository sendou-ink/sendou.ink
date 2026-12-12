import type { Page } from "@playwright/test";
import type { PresenceChoice } from "~/features/presence/presence-types";
import { PRESENCE_CHOICE_ROUTE } from "~/utils/urls";

/** The logged in user's avatar in the sidebar footer and the popover it opens to pick their status. */
export class OwnPresencePopover {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			trigger: page.getByTestId("own-presence-button"),
		};
	}

	/** Picks the status and waits for it to be saved, closing the popover again. */
	async pick(choice: PresenceChoice) {
		await this.locators.trigger.click();
		await Promise.all([
			this.page.waitForResponse(
				(response) =>
					response.request().method() === "POST" &&
					new URL(response.url()).pathname === PRESENCE_CHOICE_ROUTE,
			),
			this.page.getByTestId(`presence-choice-${choice}`).click(),
		]);
		await this.page.keyboard.press("Escape");
	}
}
