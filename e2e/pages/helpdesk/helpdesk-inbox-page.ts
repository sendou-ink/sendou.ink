import type { Page } from "@playwright/test";
import { tournamentHelpdeskPage } from "~/features/helpdesk/helpdesk-urls";
import { ADMIN_PAGE } from "~/utils/urls";
import { expect, navigate } from "../../helpers/playwright";
import { HelpdeskPostDetail } from "./helpdesk-post-detail";

/** A helpdesk's inbox for its handlers: `/admin` (the site's, its default tab) or `/to/:id/helpdesk` (a tournament's, for its organizers). */
export class HelpdeskInboxPage {
	private readonly page: Page;
	readonly detail;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.detail = new HelpdeskPostDetail(page);
		this.locators = {
			postCards: page.getByTestId("helpdesk-inbox-post"),
			detailPane: page.getByTestId("helpdesk-inbox-detail"),
			emptyOpenText: page.getByText("Nothing waiting for a handler."),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: ADMIN_PAGE });
	}

	async gotoTournament(tournamentId: number) {
		await navigate({
			page: this.page,
			url: tournamentHelpdeskPage(tournamentId),
		});
	}

	/** The card of a post in the list, by its requester's name. */
	postCard(requesterName: string) {
		return this.locators.postCards.filter({ hasText: requesterName });
	}

	/** Shows the requester's post in the detail pane beside the list. */
	async openPost(requesterName: string) {
		const card = this.postCard(requesterName);
		await card.click();
		await expect(card).toHaveAttribute("aria-current", "true");
		// the card is marked at once, the detail shows the post only when its data arrives
		await expect(this.locators.detailPane).not.toHaveAttribute(
			"aria-busy",
			"true",
		);
	}
}
