import type { Page } from "@playwright/test";
import { EDIT_WIDGETS_PAGE } from "~/utils/urls";
import { navigate, selectWeapon, submit } from "../../helpers/playwright";

/** The widgets tab of `/settings` */
export class UserEditWidgetsPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			saveButton: page.getByRole("button", { name: "Save", exact: true }),
			badgesSelector: page.getByTestId("badges-selector"),
			badgeDisplay: page.getByTestId("badge-display"),
		};
	}

	async goto() {
		await navigate({
			page: this.page,
			url: EDIT_WIDGETS_PAGE,
		});
	}

	/** Adds a widget from the gallery by its id, e.g. `"bio"` or `"join-date"`. */
	async addWidget(widgetId: string) {
		await this.addWidgetButton(widgetId).click();
	}

	addWidgetButton(widgetId: string) {
		return this.page.getByTestId(`add-widget-${widgetId}`);
	}

	/** Shown in place of the add button for a widget the user is not a supporter for. */
	supporterOnlyLabel(widgetId: string) {
		return this.page.getByTestId(`supporter-only-${widgetId}`);
	}

	async removeWidget(widgetId: string) {
		await this.page.getByTestId(`remove-widget-${widgetId}`).click();
	}

	async openWidgetSettings(widgetId: string) {
		await this.page.getByTestId(`widget-settings-${widgetId}`).click();
	}

	async selectFavoriteBadge(badgeId: number) {
		await this.locators.badgesSelector.selectOption(String(badgeId));
	}

	/** Adds one weapon to the weapon pool widget's settings, expanded after opening them. */
	async selectWeaponPoolWeapon(weaponName: string) {
		await selectWeapon({ page: this.page, name: weaponName });
	}

	/** Fills the bio widget's settings, expanded after adding it or opening them. */
	async fillBio(text: string) {
		await this.page.getByRole("textbox", { name: "Bio" }).fill(text);
	}

	async save() {
		await submit(this.page, this.locators.saveButton);
	}
}
