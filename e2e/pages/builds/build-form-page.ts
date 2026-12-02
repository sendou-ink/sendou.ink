import type { Page } from "@playwright/test";
import { newBuildBaseSchema } from "~/features/user-page/user-page-schemas";
import { userNewBuildPage } from "~/features/user-page/user-page-urls";
import type { Ability, GearType } from "~/modules/in-game-lists/types";
import { navigate } from "../../helpers/playwright";
import { createFormHelpers } from "../../helpers/playwright-form";

/** The new build form, `/u/:identifier/builds/new`, which also edits a build (`?buildId=`). */
export class BuildFormPage {
	private readonly page: Page;
	readonly form;

	constructor(page: Page) {
		this.page = page;
		this.form = createFormHelpers(page, newBuildBaseSchema);
	}

	/** Opens an empty build form. */
	async gotoNew(userId: number) {
		await navigate({ page: this.page, url: userNewBuildPage({ id: userId }) });
	}

	gearSelect(type: GearType) {
		return this.page.getByTestId(`${type}-gear-select`);
	}

	ability(ability: Ability) {
		return this.page.getByTestId(`${ability}-ability`);
	}

	weaponPoolItem(weaponName: string) {
		return this.page.getByRole("listitem").getByText(weaponName);
	}

	/** Picks the gear piece (its English name) for the head, clothes or shoes slot. */
	async selectGear(type: GearType, name: string) {
		await this.gearSelect(type).click();
		await this.page.getByPlaceholder("Search gear...").fill(name);
		await this.page
			.getByRole("listbox")
			.getByTestId(`gear-select-option-${name}`)
			.click();
	}

	/** Puts the ability in the next free slots, `times` slots in all. */
	async addAbility(ability: Ability, times = 1) {
		for (let i = 0; i < times; i++) {
			await this.page.getByTestId(`${ability}-ability-button`).click();
		}
	}
}
