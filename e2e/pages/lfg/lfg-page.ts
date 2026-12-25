import type { Page } from "@playwright/test";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import { LFG_PAGE } from "~/utils/urls";
import {
	modalClickConfirmButton,
	navigate,
	selectWeapon,
} from "../../helpers/playwright";
import { UserCard } from "../user/user-card";
import { NewLFGPostPage } from "./new-lfg-post-page";

/** The LFG board (`/lfg`): every post the viewer can see, the filter bar above them. */
export class LFGPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			addFilterButton: page.getByTestId("add-filter-button"),
			/** Shown above the viewer's own post from a week before it expires on. */
			expiryAlert: page.getByText("Post is expiring. Still looking?"),
			imageExportDialog: page.getByRole("dialog"),
			downloadImageButton: page
				.getByRole("dialog")
				.getByRole("button", { name: "Download" }),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: LFG_PAGE });
	}

	async gotoWithoutHydrating() {
		await this.page.goto(LFG_PAGE, { waitUntil: "commit" });
	}

	/** The type a post is listed under e.g. "Looking for team". */
	typeHeading(name: string) {
		return this.page.getByRole("main").getByText(name);
	}

	post(text: string) {
		return this.page.getByText(text);
	}

	/** The whole card of the post with the text: who is looking, its pills and the controls its author gets. */
	postCard(text: string) {
		return this.page.locator("[class*='wideLayout']").filter({ hasText: text });
	}

	/** Text shown in the card of the post with the text, e.g. the name of its team or of a member. */
	postCardText(postText: string, text: string) {
		return this.postCard(postText).getByText(text, { exact: true });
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

	/** Opens the form of the viewer's own post with the text. */
	async editPost(text: string) {
		await this.postCard(text).getByRole("link", { name: "Edit" }).click();
		return new NewLFGPostPage(this.page);
	}

	/** Opens the dialog the viewer's own post with the text is exported as an image from. */
	async openImageExport(text: string) {
		await this.postCard(text)
			.getByRole("button", { name: "Export image" })
			.click();
	}

	/** Deletes the viewer's own post with the text, confirming the dialog. */
	async deletePost(text: string) {
		await this.postCard(text).getByRole("button", { name: "Delete" }).click();
		await modalClickConfirmButton(this.page);
	}

	/** Answers the expiry alert of the viewer's own post: bumps it. */
	async bumpPost() {
		await this.page.getByRole("button", { name: "Click here" }).click();
	}

	/** Adds the post type filter and picks the type, e.g. "Offering coaching". */
	async filterByType(typeName: string) {
		await this.addFilter("Post type");
		await this.filterSelect("Post type").selectOption({ label: typeName });
	}

	/** Adds the spoken language filter and picks the language. */
	async filterByLanguage(code: UnifiedLanguageCode) {
		await this.addFilter("Spoken language");
		await this.filterSelect("Spoken language").selectOption(code);
	}

	/** Adds the weapon pool filter and picks a weapon, e.g. "Splattershot". */
	async filterByWeapon(weaponName: string) {
		await this.addFilter("Weapon pool");
		await selectWeapon({ page: this.page, name: weaponName });
	}

	/** Adds the plus tier filter and picks the tier, e.g. "+2 or above". */
	async filterByPlusTier(tierName: string) {
		await this.addFilter("Plus tier");
		await this.filterSelect("Plus tier").selectOption({ label: tierName });
	}

	/** Adds the timezone filter: posts whose timezone's clock is at most this many hours from the viewer's either way. */
	async filterByTimezoneHourDifference(hours: number) {
		await this.addFilter("Timezone hour difference");
		await this.page
			.getByRole("spinbutton", { name: "Timezone hour difference" })
			.fill(String(hours));
	}

	private async addFilter(name: string) {
		await this.locators.addFilterButton.click();
		await this.page.getByRole("menuitem", { name }).click();
	}

	private filterSelect(name: string) {
		return this.page.getByRole("combobox", { name, exact: true });
	}
}
