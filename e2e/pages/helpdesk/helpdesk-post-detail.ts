import type { Page } from "@playwright/test";
import { addParticipantActionSchema } from "~/features/helpdesk/helpdesk-schemas";
import {
	expect,
	modalClickConfirmButton,
	submit,
} from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";

/**
 * A helpdesk post with its conversation, as its page and the inbox's detail pane both show it. A
 * handler's conversation has the "Reply to <requester>" / "Internal note" panels both mounted, so the
 * composer and messages are the visible panel's.
 */
export class HelpdeskPostDetail {
	private readonly page: Page;
	readonly locators;
	private readonly addParticipantForm;

	constructor(page: Page) {
		this.page = page;
		this.addParticipantForm = createFormHelpers(
			page,
			addParticipantActionSchema,
			{ submitTestId: "helpdesk-add-participant-submit" },
		);
		const main = page.getByRole("main");
		this.locators = {
			status: main.getByTestId("helpdesk-post-status").first(),
			assignee: main.getByTestId("helpdesk-assignee"),
			oneClickChecks: main.getByTestId("helpdesk-one-click-checks"),
			oneClickButton: main.getByTestId("helpdesk-one-click-button"),
			/** The users a handler added to the thread, under "Also in the conversation". */
			addedUsers: main.getByTestId("helpdesk-added-users"),
			/** A handler's note next to the requester that they are banned from the site. */
			authorBanned: main.getByTestId("helpdesk-author-banned"),
			messages: main.getByTestId("chat-message-row").filter({ visible: true }),
			pendingMessages: main
				.locator("[class*='messageContentsPending']")
				.filter({ visible: true }),
			composer: main
				.getByRole("combobox", { name: "Message" })
				.filter({ visible: true }),
			/** Shown to the requester in place of the composer once the request is resolved. */
			resolvedNote: main.getByText(
				"The request is closed. Open a new one if you still need help.",
			),
		};
	}

	/** The value of one of the post's facts, by its label (e.g. "Ban reason"). */
	fact(label: string) {
		return this.page
			.getByRole("main")
			.locator("dt", { hasText: label })
			.locator("xpath=following-sibling::dd[1]");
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

	/** As a handler, marks the request of a banned requester resolved and takes away their helpdesk access, through the confirmation dialog. */
	async resolveAndRevokeHelpdesk() {
		await this.openMoreActions();
		await this.page
			.getByTestId("helpdesk-resolve-and-revoke-helpdesk-button")
			.click();
		await modalClickConfirmButton(this.page);
	}

	/** As a handler, adds the user to the request's conversation through the more actions menu. */
	async addParticipant(username: string) {
		await this.openMoreActions();
		await this.page.getByTestId("helpdesk-add-participant-button").click();
		await this.addParticipantForm.selectUser("userId", username);
		await this.addParticipantForm.submit();
	}

	private openMoreActions() {
		return this.page
			.getByRole("main")
			.getByTestId("helpdesk-more-actions-button")
			.click();
	}

	/** As a handler, runs the category's one-click action (e.g. adding the player), which resolves the request too. */
	runOneClick() {
		return submit(this.page, this.locators.oneClickButton);
	}
}
