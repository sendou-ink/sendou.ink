import type { Locator, Page } from "@playwright/test";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { COMP_ANALYZER_URL } from "~/utils/urls";
import { navigate } from "../../helpers/playwright";

type Categorization = "category" | "sub" | "special";

export class CompAnalyzerPage {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		const selectedWeapons = page.getByTestId("selected-weapons");
		this.locators = {
			selectedWeapons,
			emptyWeaponSlots: selectedWeapons.getByTestId("empty-weapon-slot"),
			weaponGridToggle: page.getByTestId("weapon-grid-toggle"),
			categorizationToggle: page.getByTestId("categorization-toggle"),
			rangeVisualization: page.getByTestId("range-visualization"),
			rangeToggle: page.getByTestId("range-toggle"),
		};
	}

	async goto() {
		await navigate({ page: this.page, url: COMP_ANALYZER_URL });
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

	constructor(root: Locator) {
		this.root = root;
	}

	get toggle() {
		return this.root.getByTestId("damage-combo-toggle");
	}

	get content() {
		return this.root.locator(".content, [class*='content']");
	}

	get damageValues() {
		return this.root.locator("[class*='damageValue']");
	}

	get inkTimes() {
		return this.root.locator("[class*='inkTime']");
	}

	get damageTypeLabels() {
		return this.root.locator("[class*='damageTypeLabel']");
	}

	get filteredItems() {
		return this.root.locator("button[class*='filteredItem']");
	}

	get subDefenseSlider() {
		return this.sliders.first();
	}

	get inkResistanceSlider() {
		return this.sliders.nth(1);
	}

	async toggleCollapsed() {
		await this.toggle.click();
	}

	private get sliders() {
		return this.root.locator("input[type='range']");
	}
}
