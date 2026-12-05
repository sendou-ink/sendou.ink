import type { Locator, Page } from "@playwright/test";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { COMP_ANALYZER_URL } from "~/utils/urls";
import { expectIsHydrated, navigate } from "../../helpers/playwright";

type Categorization = "category" | "sub" | "special";

export class CompAnalyzerPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		const selectedWeapons = page.getByTestId("selected-weapons");
		this.locators = {
			selectedWeapons,
			weaponGrid: page.getByTestId("weapon-grid"),
			emptyWeaponSlots: selectedWeapons.getByTestId("empty-weapon-slot"),
			weaponGridToggle: page.getByTestId("weapon-grid-toggle"),
			categorizationToggle: page.getByTestId("categorization-toggle"),
			rangeVisualization: page.getByTestId("range-visualization"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: COMP_ANALYZER_URL });
	}

	/** Reloads the page, which rebuilds the composition from the URL alone. */
	async reload() {
		await this.page.reload();
		await expectIsHydrated(this.page);
	}

	/** The heading of one weapon group in the grid, e.g. "shooters" or "Splat Bomb". */
	weaponGroupHeading(name: string) {
		return this.locators.weaponGrid.getByText(name, { exact: true });
	}

	get damageCombos() {
		return new DamageComboList(this.page.getByTestId("damage-combo-list"));
	}

	selectedWeapon(index: number) {
		return this.page.getByTestId(`selected-weapon-${index}`);
	}

	categorizationRadio(categorization: Categorization) {
		return this.page.getByTestId(`categorization-${categorization}`);
	}

	weaponButton(weaponSplId: MainWeaponId) {
		return this.page.getByTestId(`weapon-button-${weaponSplId}`);
	}

	async selectWeapon(weaponSplId: MainWeaponId) {
		await this.weaponButton(weaponSplId).click();
	}

	async removeWeapon(index: number) {
		await this.page.getByTestId(`remove-weapon-${index}`).click();
	}

	async selectCategorization(categorization: Categorization) {
		await this.categorizationRadio(categorization).click();
	}

	async toggleWeaponGrid() {
		await this.locators.weaponGridToggle.click();
	}
}

class DamageComboList {
	readonly root: Locator;
	readonly locators;

	constructor(root: Locator) {
		this.root = root;
		this.locators = {
			content: root.getByTestId("damage-combo-content"),
			damageValues: root.getByTestId("damage-combo-value"),
			inkTimes: root.getByTestId("damage-combo-ink-time"),
			damageTypeLabels: root.getByTestId("damage-combo-type"),
			filteredItems: root.getByTestId("damage-combo-filtered-item"),
			subDefenseSlider: root.getByLabel("Enemy Sub Defense Up"),
			inkResistanceSlider: root.getByLabel("Enemy Ink Resistance Up"),
		};
	}

	async toggleCollapsed() {
		await this.root.getByTestId("damage-combo-toggle").click();
	}

	/** Every damage value shown, in order, as one comparable string. */
	async damageValuesText() {
		const values = await this.locators.damageValues.allTextContents();
		return values.join(",");
	}

	/** The shortest "finished off by enemy ink" time shown, in frames. Null when no combo shows one. */
	async shortestInkTimeFrames() {
		const labels = await this.locators.inkTimes.allTextContents();
		if (labels.length === 0) return null;

		return Math.min(...labels.map((label) => Number.parseInt(label, 10)));
	}

	/** Hides one damage source from the combos by clicking its label, returning the label's text. */
	async filterOutFirstDamageType() {
		const label = this.locators.damageTypeLabels.first();
		const text = await label.innerText();
		await label.click();

		return text;
	}
}
