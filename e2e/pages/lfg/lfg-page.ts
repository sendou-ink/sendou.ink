import type { Page } from "@playwright/test";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { LFG_PAGE } from "~/utils/urls";
import { modalClickConfirmButton, navigate } from "../../helpers/playwright";
import { UserCard } from "../user/user-card";
import { NewLFGPostPage } from "./new-lfg-post-page";

export class LFGPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			addFilterButton: page.getByTestId("add-filter-button"),
			languageFilterSelect: page.getByRole("combobox", {
				name: "Spoken language",
				exact: true,
			}),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: LFG_PAGE });
	}

	post(text: string) {
		return this.page.getByText(text);
	}

	/** The whole card of the post with the text: who is looking, its pills and the controls its author gets. */
	postCard(text: string) {
		return this.page.locator("[class*='wideLayout']").filter({ hasText: text });
	}

	/** The languages of a post, rendered as one pill e.g. "JA / KO". Of every post, unless the text of one is given. */
	languagePill(languages: string, postText?: string) {
		const root = postText ? this.postCard(postText) : this.page;

		return root.getByText(languages, { exact: true });
	}

	openUserCard(name: string) {
		return UserCard.open(
			this.page,
			this.page.getByRole("button", { name }).first(),
		);
	}

	async editPost(text: string) {
		await this.postCard(text).getByRole("link", { name: "Edit" }).click();
		return new NewLFGPostPage(this.page);
	}

	/** Deletes the viewer's own post with the text, confirming the dialog. */
	async deletePost(text: string) {
		await this.postCard(text).getByRole("button", { name: "Delete" }).click();
		await modalClickConfirmButton(this.page);
	}

	async addLanguageFilter() {
		await this.locators.addFilterButton.click();
		await this.page.getByRole("menuitem", { name: "Spoken language" }).click();
	}

	async selectFilterLanguage(code: UnifiedLanguageCode) {
		await this.locators.languageFilterSelect.selectOption(code);
	}
}
