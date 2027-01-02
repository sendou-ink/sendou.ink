import type { Page } from "@playwright/test";
import {
	addChatEmoteSchema,
	addChatStickerSchema,
	clockFormatSchema,
	disableBuildAbilitySortingSchema,
	spoilerFreeModeSchema,
} from "~/features/settings/settings-schemas";
import { SETTINGS_PAGE } from "~/utils/urls";
import {
	expect,
	expectIsHydrated,
	navigate,
	submit,
	waitForPOSTResponse,
} from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";

type SettingsTab =
	| "profile"
	| "preferences"
	| "locale"
	| "theme"
	| "sounds"
	| "chat";

/** `/settings` preference toggles and the theme tab; the match profile tab has its own page object. */
export class SettingsPage {
	private readonly page: Page;
	readonly locators;
	private readonly buildAbilitySortingForm;
	private readonly clockFormatForm;
	private readonly spoilerFreeModeForm;
	private readonly addChatStickerForm;
	private readonly addChatEmoteForm;

	constructor(page: Page) {
		this.page = page;
		this.buildAbilitySortingForm = createFormHelpers(
			page,
			disableBuildAbilitySortingSchema,
		);
		this.clockFormatForm = createFormHelpers(page, clockFormatSchema);
		this.spoilerFreeModeForm = createFormHelpers(page, spoilerFreeModeSchema);
		this.addChatStickerForm = createFormHelpers(page, addChatStickerSchema);
		this.addChatEmoteForm = createFormHelpers(page, addChatEmoteSchema);
		const stickersSection = page.getByRole("region", {
			name: "Custom stickers",
		});
		const emotesSection = page.getByRole("region", { name: "Custom emotes" });
		this.locators = {
			buildAbilitySortingToggle: page.getByLabel(
				this.buildAbilitySortingForm.getLabel("newValue"),
			),
			baseHueSlider: page.locator("#base-hue"),
			saveThemeButton: page.getByRole("button", { name: "Save" }).first(),
			resetThemeButton: page.getByRole("button", { name: "Reset" }).first(),
			// matches both the English and the Japanese label so the language test
			// can switch back after leaving the UI in Japanese
			pageHeading: page.getByRole("heading", { name: /^(Settings|設定)$/ }),
			languageSelect: page.getByLabel(/^(Language|言語) *$/),
			gameLanguageSelect: page.getByLabel("In-game names"),
			themeSelect: page.getByRole("combobox", { name: "Theme" }),
			htmlRoot: page.locator("html"),
			volumeSlider: page.getByRole("slider"),
			refreshFromDiscordButton: page.getByRole("button", {
				name: "Refresh",
				exact: true,
			}),
			refreshWhileImpersonatingToast: page.getByText(
				"Can't refresh from Discord while impersonating",
			),
			resetQuickAccessButton: page.getByRole("button", {
				name: "Reset to default",
			}),
			removeAllQuickAccessButton: page.getByRole("button", {
				name: "Remove all",
			}),
			logOutButton: page.getByRole("button", { name: "Log out" }),
			customNameInput: page.getByLabel("Custom name"),
			unsavedChangesWarning: page.getByText("Unsaved changes"),
			stickersSection,
			customStickers: page.getByTestId("custom-sticker"),
			stickerFileInput: stickersSection.locator('input[type="file"]'),
			stickerSupporterOnlyText: page.getByText(
				"Custom stickers are a supporter perk.",
			),
			emotesSection,
			customEmotes: page.getByTestId("custom-emote"),
			emoteFileInput: emotesSection.locator('input[type="file"]'),
		};
	}

	async goto(tab?: SettingsTab) {
		await navigate({
			page: this.page,
			url: tab ? `${SETTINGS_PAGE}?tab=${tab}` : SETTINGS_PAGE,
		});
	}

	/** Submits the log out form; a native form POST followed by a redirect to the front page. */
	async logOut() {
		await this.locators.logOutButton.click();
		await expect(this.page).toHaveURL("/");
		await expectIsHydrated(this.page);
	}

	async selectTab(
		name:
			| "Profile"
			| "Match profile"
			| "Preferences"
			| "Locale"
			| "Theme"
			| "Sounds",
	) {
		await this.page.getByRole("tab", { name, exact: true }).click();
	}

	/** Picks a tab from the menu narrow screens show in place of the tab list. */
	async openFromMenu(name: "Preferences") {
		await this.page.getByRole("main").getByRole("link", { name }).click();
	}

	async disableBuildAbilitySorting() {
		await this.goto("preferences");
		await this.checkDisableBuildAbilitySortingToggle();
	}

	/** Checks the toggle on an already open preferences tab. */
	async checkDisableBuildAbilitySortingToggle() {
		await waitForPOSTResponse(this.page, () =>
			this.buildAbilitySortingForm.check("newValue"),
		);
	}

	async setClockFormat(format: "12h" | "24h") {
		await this.goto("locale");
		await waitForPOSTResponse(this.page, () =>
			this.clockFormatForm.select("newValue", format),
		);
	}

	async enableSpoilerFreeMode() {
		await this.goto("preferences");
		await waitForPOSTResponse(this.page, () =>
			this.spoilerFreeModeForm.check("newValue"),
		);
	}

	async selectLanguage(name: "English" | "日本語") {
		await this.locators.languageSelect.selectOption({ label: name });
	}

	/** Selects the language of in-game names on the locale tab by its native name. */
	async selectGameLanguage(name: "English" | "日本語") {
		await this.locators.gameLanguageSelect.selectOption({ label: name });
		await expect(this.page).toHaveURL(/gameLng=/);
	}

	async setTheme(theme: "Auto" | "Dark" | "Light") {
		await waitForPOSTResponse(this.page, async () => {
			await this.locators.themeSelect.selectOption({ label: theme });
		});
	}

	/** Picks the image as is (no crop step) and uploads it under `name` on an open chat tab. */
	async uploadSticker({ filePath, name }: { filePath: string; name: string }) {
		await this.locators.stickerFileInput.setInputFiles(filePath);
		await this.locators.stickerFileInput.waitFor({ state: "detached" });
		await this.addChatStickerForm.fill("name", name);
		await submit(
			this.page,
			this.locators.stickersSection.getByTestId("submit-button"),
		);
	}

	/** Picks the image as is and uploads it under the shortcode `name` on an open chat tab. */
	async uploadEmote({ filePath, name }: { filePath: string; name: string }) {
		await this.locators.emoteFileInput.setInputFiles(filePath);
		await this.locators.emoteFileInput.waitFor({ state: "detached" });
		await this.addChatEmoteForm.fill("name", name);
		await submit(
			this.page,
			this.locators.emotesSection.getByTestId("submit-button"),
		);
	}

	async renameCustomImage({ from, to }: { from: string; to: string }) {
		await this.page.getByRole("button", { name: `Rename ${from}` }).click();
		const dialog = this.page.getByRole("dialog");
		await dialog
			.getByRole("textbox", { name: /^(Sticker|Emote) name/ })
			.fill(to);
		await waitForPOSTResponse(this.page, () =>
			dialog.getByRole("button", { name: "Save" }).click(),
		);
	}

	async deleteCustomImage(name: string) {
		await this.page.getByRole("button", { name: `Delete ${name}` }).click();
		await waitForPOSTResponse(this.page, () =>
			this.page
				.getByRole("dialog")
				.getByRole("button", { name: "Delete" })
				.click(),
		);
	}

	async addQuickAccess(name: string) {
		await waitForPOSTResponse(this.page, () =>
			this.quickAccessEditor.getByRole("button", { name, exact: true }).click(),
		);
	}

	async removeQuickAccess(name: string) {
		await waitForPOSTResponse(this.page, () =>
			this.quickAccessEditor
				.getByRole("button", { name: `Remove ${name}`, exact: true })
				.click(),
		);
	}

	async removeAllQuickAccess() {
		await waitForPOSTResponse(this.page, () =>
			this.locators.removeAllQuickAccessButton.click(),
		);
	}

	async resetQuickAccess() {
		await waitForPOSTResponse(this.page, () =>
			this.locators.resetQuickAccessButton.click(),
		);
	}

	/** Moves the icon to the place of the one before it, by keyboard. */
	async moveQuickAccessBack(name: string) {
		await this.quickAccessEditor
			.getByRole("button", { name: `${name} (drag to reorder)`, exact: true })
			.press("Space");
		await this.page.keyboard.press("ArrowLeft");
		await waitForPOSTResponse(this.page, () =>
			this.page.keyboard.press("Space"),
		);
	}

	private get quickAccessEditor() {
		return this.page.getByRole("region", { name: "Quick access icons" });
	}

	soundCheckbox(name: string) {
		return this.page.getByRole("checkbox", { name });
	}

	async setSoundVolume(value: string) {
		await this.locators.volumeSlider.fill(value);
	}

	async setBaseHue(value: string) {
		await this.locators.baseHueSlider.fill(value);
	}

	async saveTheme() {
		await waitForPOSTResponse(this.page, () =>
			this.locators.saveThemeButton.click(),
		);
	}

	async resetTheme() {
		await waitForPOSTResponse(this.page, () =>
			this.locators.resetThemeButton.click(),
		);
	}

	/** Whether custom theme colors are applied to the page, for polling. */
	hasCustomTheme() {
		return this.page
			.locator("html")
			.evaluate((el) => el.style.getPropertyValue("--_base-h") !== "");
	}

	scrollY() {
		return this.page.evaluate(() => window.scrollY);
	}

	async reload() {
		await this.page.reload();
		await expectIsHydrated(this.page);
	}
}
