import type { Page } from "@playwright/test";
import type { AbilityFilter } from "~/features/builds/builds-types";

/** The ability, mode, date (and on a user's page weapon and visibility) filters next to a build list. */
export class BuildFilters {
	private readonly page: Page;

	constructor(page: Page) {
		this.page = page;
	}

	/** The mode filter's options, shown with the other filters. */
	get modeOptions() {
		return this.page.getByRole("radiogroup", { name: "Mode" });
	}

	/** Adds a filter for the ability (its English name, e.g. "Ink Saver (Main)"), or removes it if added already. */
	async toggleAbility(abilityName: string) {
		await this.page
			.getByRole("button", { name: abilityName, exact: true })
			.click();
	}

	/** Switches the ability filter between has, doesn't have, at least and at most. */
	async setAbilityCondition(condition: AbilityFilter["type"]) {
		await this.page
			.getByTestId("ability-filter-type-select")
			.selectOption(condition);
	}

	/** Sets the ability points an at least or at most filter compares to. */
	async setAbilityPoints(ap: number) {
		await this.page
			.getByTestId("ability-filter-ap-select")
			.selectOption(String(ap));
	}

	/** Picks an option of the mode, date, weapon or visibility filter by its label. */
	async choose(optionName: string | RegExp) {
		await this.page
			.getByRole("radio", { name: optionName, exact: true })
			.click();
	}
}
