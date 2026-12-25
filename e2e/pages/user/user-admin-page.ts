import type { Page } from "@playwright/test";
import { addModNoteSchema } from "~/features/user-page/user-page-schemas";
import { userAdminPage } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";

/** `/u/:identifier/admin` */
export class UserAdminPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		const reportsList = page.getByTestId("user-reports-list");
		const banLog = page.getByTestId("ban-log");
		this.locators = {
			reportsList,
			reportDetails: reportsList.locator("details"),
			banLog,
			/** Bans and unbans of the user, latest first. */
			banLogEntries: banLog.locator(":scope > div"),
		};
	}

	async goto(userId: number) {
		await navigate({ page: this.page, url: userAdminPage({ id: userId }) });
	}

	totalReportsText(count: number) {
		return this.page.getByText(`${count} total`);
	}

	text(content: string) {
		return this.page.getByText(content);
	}

	/** Writes a new mod note about the user and saves it. */
	async addModNote(text: string) {
		await this.page.getByRole("button", { name: "New note" }).click();
		const form = createFormHelpers(this.page, addModNoteSchema);
		await form.fill("value", text);
		await form.submit();
	}

	async openFirstReport() {
		await this.locators.reportsList.locator("summary").first().click();
	}
}
