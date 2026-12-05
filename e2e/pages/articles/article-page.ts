import type { Page } from "@playwright/test";
import { articlePage } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";

/** `/a/:slug`, one article */
export class ArticlePage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			byline: page.getByTestId("article-byline"),
		};
	}

	async goto(slug: string) {
		await navigate({ page: this.page, url: articlePage(slug) });
	}

	heading(title: string) {
		return this.page
			.getByRole("article")
			.getByRole("heading", { level: 1, name: title, exact: true });
	}

	authorLink(name: string) {
		return this.locators.byline.getByRole("link", { name, exact: true });
	}

	text(content: string) {
		return this.page.getByRole("article").getByText(content);
	}
}
