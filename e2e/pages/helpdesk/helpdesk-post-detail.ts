import type { Page } from "@playwright/test";
import { expect, submit } from "../../helpers/playwright";

/**
 * A helpdesk post with its conversation, as its page and the inbox's detail pane both show it. A
 * handler's conversation has the "Reply to <requester>" / "Internal note" panels both mounted, so the
 * composer and messages are the visible panel's.
 */
export class HelpdeskPostDetail {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		const main = page.getByRole("main");
		this.locators = {
			status: main.getByTestId("helpdesk-post-status").first(),
			assignee: main.getByTestId("helpdesk-assignee"),
			oneClickChecks: main.getByTestId("helpdesk-one-click-checks"),
			oneClickButton: main.getByTestId("helpdesk-one-click-button"),
			messages: main.getByTestId("chat-message-row").filter({ visible: true }),
			pendingMessages: main
				.locator("[class*='messageContentsPending']")
				.filter({ visible: true }),
			composer: main
				.getByRole("combobox", { name: "Message" })
				.filter({ visible: true }),
			/** Shown to the requester in place of the composer once the request is resolved. */
			resolvedNote: main.getByText(
				"The request is resolved. Open a new one if you still need help.",
			),
		};
	}

	message(text: string | RegExp) {
		return this.locators.messages.filter({ hasText: text });
	}

	/** Writes in the post's thread, the requester's conversation with the handlers. */
	async reply(contents: string) {
		await this.locators.composer.fill(contents);
		await this.locators.composer.press("Enter");
		await expect(this.message(contents)).toBeVisible();
		await expect(this.locators.pendingMessages).toHaveCount(0);
	}

	/** As a handler, marks the request resolved. */
	resolve() {
		return submit(this.page, "helpdesk-resolve-button");
	}

	/** As a handler, runs the category's one-click action (e.g. adding the player), which resolves the request too. */
	runOneClick() {
		return submit(this.page, this.locators.oneClickButton);
	}
}
