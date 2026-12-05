import type { Locator, Page } from "@playwright/test";
import type {
	CalculatorDamageType,
	DamageReceiver,
} from "~/features/object-damage-calculator/calculator-types";
import { OBJECT_DAMAGE_CALCULATOR_URL } from "~/utils/urls";
import {
	expectIsHydrated,
	navigate,
	setSwitch,
} from "../../helpers/playwright";

export class ObjectDamageCalculatorPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.locators = {
			weaponLanding: page.getByTestId("weapon-landing"),
			backToWeaponLandingLink: page
				.getByRole("main")
				.getByRole("link", { name: "Back", exact: true }),
			abilityPointsSelect: page.locator("text=Amount of"),
			multiplierSwitch: page.getByTestId("multi-switch"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: OBJECT_DAMAGE_CALCULATOR_URL });
	}

	/** Reloads the page, which restores the calculator from the URL alone. */
	async reload() {
		await this.page.reload();
		await expectIsHydrated(this.page);
	}

	/** The page's heading, which names the weapon the damages are of. */
	weaponHeading(name: string) {
		return this.page.getByRole("heading", { name, exact: true, level: 1 });
	}

	/** A shown value as a number. A single read: poll it when asserting a change. */
	async numberOf(value: Locator) {
		return Number(await value.innerText());
	}

	hitPoints(receiver: DamageReceiver = "Chariot") {
		return this.page.getByTestId(`hp-${receiver}`);
	}

	damage(receiver: DamageReceiver = "Chariot") {
		return this.page.getByTestId(`dmg-${receiver}`);
	}

	hitsToDestroy(receiver: DamageReceiver = "Chariot") {
		return this.page.getByTestId(`htd-${receiver}`);
	}

	/** Picks a weapon from the landing shown when no weapon is selected yet */
	async pickWeapon(name: string) {
		const { weaponLanding } = this.locators;
		await weaponLanding.getByRole("searchbox").fill(name);
		await weaponLanding.getByText(name, { exact: true }).click();
	}

	async changeWeapon(name: string) {
		await this.locators.backToWeaponLandingLink.click();
		await this.pickWeapon(name);
	}

	async selectDamageType(damageType: CalculatorDamageType) {
		await this.page
			.locator(`label[for="chip-radio-damage-${damageType}"]`)
			.click();
	}

	async selectAbilityPoints(abilityPoints: number) {
		await this.locators.abilityPointsSelect.selectOption(String(abilityPoints));
	}

	/** Whether a multi-shot weapon's damage counts all its shots (the three arrows of a Tri-Stringer), as it does to begin with. */
	async setMultiplier(isOn: boolean) {
		await setSwitch(this.locators.multiplierSwitch, isOn);
	}
}
