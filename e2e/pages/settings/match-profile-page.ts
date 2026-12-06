import { expect, type Page } from "@playwright/test";
import { updateMatchProfileSchema } from "~/features/settings/match-profile-schemas";
import { MATCH_PROFILE_PAGE } from "~/utils/urls";
import { navigate, submit } from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";
import { MapModePreferencesField } from "./map-mode-preferences-field";

export class MatchProfilePage {
	private readonly page: Page;
	readonly form;
	readonly maps;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.form = createFormHelpers(page, updateMatchProfileSchema);
		this.maps = new MapModePreferencesField(page);
		this.locators = {
			avoidedModePoolError: page.getByText(
				"Can't have map pool for a mode that was avoided",
			),
			noScreenEnableButton: page.getByTestId("no-screen-enable"),
			noScreenEnabledStatus: page.getByTestId("no-screen-enabled"),
			noScreenAcknowledgeCheckbox: page.getByRole("checkbox", {
				name: "I have read this and need Splattercolor Screen banned",
			}),
			noScreenConfirmButton: page.getByRole("button", { name: "Confirm" }),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: MATCH_PROFILE_PAGE });
	}

	/** Enables avoiding Splattercolor Screen through the acknowledgement it asks for, which saves it at once for good. */
	async enableNoScreen() {
		await this.locators.noScreenEnableButton.click();
		await this.locators.noScreenAcknowledgeCheckbox.check();
		await this.locators.noScreenConfirmButton.click();
		await expect(this.locators.noScreenEnabledStatus).toBeVisible();
	}

	async save() {
		await submit(this.page);
	}
}
