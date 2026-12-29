import type { Page } from "@playwright/test";
import { HELPDESK_REQUEST_SCHEMAS } from "~/features/helpdesk/helpdesk-schemas";
import {
	helpdeskNewPage,
	tournamentHelpdeskNewPage,
} from "~/features/helpdesk/helpdesk-urls";
import { navigate, submit } from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";

const SEND_BUTTON_TEST_ID = "helpdesk-send-button";

/** `/helpdesk/new` and `/to/:id/helpdesk/new`: the category picker, then the picked category's request form. */
export class NewHelpdeskPostPage {
	private readonly page: Page;
	readonly questionForm;
	readonly addPlayerForm;
	readonly banAppealForm;

	constructor(page: Page) {
		this.page = page;
		this.questionForm = createFormHelpers(
			page,
			HELPDESK_REQUEST_SCHEMAS.QUESTION,
			{ submitTestId: SEND_BUTTON_TEST_ID },
		);
		this.banAppealForm = createFormHelpers(
			page,
			HELPDESK_REQUEST_SCHEMAS.BAN_APPEAL,
			{ submitTestId: SEND_BUTTON_TEST_ID },
		);
		this.addPlayerForm = createFormHelpers(
			page,
			HELPDESK_REQUEST_SCHEMAS.ADD_PLAYER,
			{ submitTestId: SEND_BUTTON_TEST_ID },
		);
	}

	async goto() {
		await navigate({ page: this.page, url: helpdeskNewPage() });
	}

	async gotoTournament(tournamentId: number) {
		await navigate({
			page: this.page,
			url: tournamentHelpdeskNewPage(tournamentId),
		});
	}

	/** Opens the form of the category, by the name the picker shows (e.g. "Add a player"). */
	async pickCategory(name: string) {
		await this.openCategory(name);
		await this.page.getByRole("heading", { name, exact: true }).waitFor();
	}

	/** Clicks the category in the picker, wherever it leads. */
	async openCategory(name: string) {
		await this.page
			.getByRole("main")
			.getByRole("link")
			.filter({ hasText: name })
			.click();
	}

	/** Files the request, which lands on its page. */
	send() {
		return submit(this.page, SEND_BUTTON_TEST_ID);
	}
}
