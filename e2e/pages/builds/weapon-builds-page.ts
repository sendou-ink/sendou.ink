import type { Page } from "@playwright/test";
import type { ModeShort } from "~/modules/in-game-lists/types";
import { weaponBuildPage } from "~/utils/urls";
import { expect, navigate } from "../../helpers/playwright";
import { BuildCard } from "./build-card";
import { BuildFilters } from "./build-filters";
import { PopularBuildsPage } from "./popular-builds-page";

/** A weapon's builds page, `/builds/:slug`. */
export class WeaponBuildsPage {
	private readonly page: Page;
	readonly filters;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.filters = new BuildFilters(page);
		this.locators = {
			buildCards: page.getByTestId("build-card"),
			abilityStatsTab: page.getByRole("tab", { name: /Ability stats/ }),
			popularBuildsTab: page.getByRole("tab", { name: /Popular builds/ }),
			expandStackButtons: page.getByTestId("expand-build-stack"),
			collapseStackButtons: page.getByTestId("collapse-build-stack"),
		};
	}

	async goto(weaponSlug: string) {
		await navigate({ page: this.page, url: weaponBuildPage(weaponSlug) });
	}

	buildCard(nth: number) {
		return new BuildCard(this.locators.buildCards.nth(nth));
	}

	/** Expands the first author's stack to show all of their builds. */
	async expandStack() {
		await this.locators.expandStackButtons.first().click();
	}

	/** Folds the first expanded author's builds back into a stack. */
	async collapseStack() {
		await this.locators.collapseStackButtons.first().click();
	}

	/** Expands every author's stack, one at a time, so each build has a card of its own. */
	async expandBuildStacks() {
		const buttons = this.locators.expandStackButtons;
		await expect(this.locators.buildCards.first()).toBeVisible();

		for (let count = await buttons.count(); count > 0; count--) {
			await buttons.first().click();
			await expect(buttons).toHaveCount(count - 1);
		}
	}

	/** Switches to the weapon's ability stats tab. */
	async openAbilityStats() {
		await this.locators.abilityStatsTab.click();
	}

	/** Switches to the weapon's popular builds tab. */
	async openPopularBuilds() {
		await this.locators.popularBuildsTab.click();
		return new PopularBuildsPage(this.page);
	}

	modeBadge(mode: ModeShort) {
		return this.page.getByTestId(`build-mode-${mode}`);
	}
}
