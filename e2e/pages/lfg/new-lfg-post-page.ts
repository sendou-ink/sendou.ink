import type { Page } from "@playwright/test";
import { lfgNewSchema } from "~/features/lfg/lfg-schemas";
import { lfgNewPostPage } from "~/features/lfg/lfg-urls";
import { navigate, submit } from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";

/** The form of a new LFG post (`/lfg/new`), and of an existing one when editing it. */
export class NewLFGPostPage {
	private readonly page: Page;
	readonly form;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.form = createFormHelpers(page, lfgNewSchema);
		this.locators = {
			typeSelect: page.locator('select[name="type"]'),
			/** The types the user can still pick, by their name e.g. "Looking for team". */
			typeOptions: page.locator('select[name="type"] option'),
			timezoneSelect: page.locator('select[name="timezone"]'),
			noMorePostsText: page.getByText("You can't create any more posts"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: lfgNewPostPage() });
	}

	async gotoWithoutHydrating() {
		await this.page.goto(lfgNewPostPage(), { waitUntil: "commit" });
	}

	/** The language checkboxes are labeled by their own name e.g. "日本語". */
	checkLanguage(name: string) {
		return this.page.getByLabel(name).check();
	}

	uncheckLanguage(name: string) {
		return this.page.getByLabel(name).uncheck();
	}

	/** A team member's checkbox of a team post, labeled by their name and role e.g. "Sendou (Flex)". */
	teammate(label: string) {
		return this.page.getByLabel(label, { exact: true });
	}

	async save() {
		await submit(this.page);
	}
}
