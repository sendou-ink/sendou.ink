import type { Locator } from "@playwright/test";
import type { Ability } from "~/modules/in-game-lists/types";

export class BuildCard {
	readonly root: Locator;

	constructor(root: Locator) {
		this.root = root;
	}

	get title() {
		return this.root.getByTestId("build-title");
	}

	/** Marks a private build, which only its author sees. */
	get privateIndicator() {
		return this.root.getByTestId("build-private");
	}

	/** Shown on a weapon its author has reached the top 500 of X Rank with. */
	get top500Crown() {
		return this.root.getByTestId("top500-crown");
	}

	/** The twelve ability slots in the order shown, head gear's main ability first. */
	get abilities() {
		return this.root.getByTestId(/-ability$/);
	}

	/** The ability slots holding the given ability. */
	abilitiesOf(ability: Ability) {
		return this.root.getByTestId(`${ability}-ability`);
	}

	gearImage(gearName: string) {
		return this.root.getByAltText(gearName, { exact: true });
	}

	weaponImage(weaponName: string) {
		return this.root.getByAltText(weaponName);
	}

	modeImage(modeName: string) {
		return this.root.getByAltText(modeName);
	}
}
