import type { Page } from "@playwright/test";
import { FAQ_PAGE } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";

/** `/faq` */
export class FaqPage {
	private readonly page: Page;

	constructor(page: Page) {
		this.page = page;
	}

	async goto() {
		await navigate({ page: this.page, url: FAQ_PAGE });
	}

	/** From another page, through its footer. */
	async openFromFooter() {
		await this.page
			.getByRole("contentinfo")
			.getByRole("link", { name: "FAQ" })
			.click();
	}

	question(text: string) {
		return this.page.getByText(text);
	}

	/** Visible once its question is clicked. */
	answer(text: string) {
		return this.page.getByText(text);
	}
}
