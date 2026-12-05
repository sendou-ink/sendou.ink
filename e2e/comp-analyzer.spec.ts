import { expect, test } from "./helpers/playwright";
import { CompAnalyzerPage } from "./pages/comp-analyzer/comp-analyzer-page";

test.describe("Composition Analyzer", () => {
	test("selects up to four weapons, removes one and restores the composition from the URL", async ({
		page,
	}) => {
		const compAnalyzer = new CompAnalyzerPage(page);
		await compAnalyzer.goto();

		await expect(compAnalyzer.locators.selectedWeapons).toBeVisible();

		await expect(compAnalyzer.locators.emptyWeaponSlots).toHaveCount(4);

		await compAnalyzer.selectWeapon(40);

		await expect(compAnalyzer.selectedWeapon(0)).toContainText("Splattershot");
		await expect(compAnalyzer.locators.emptyWeaponSlots).toHaveCount(3);

		await compAnalyzer.removeWeapon(0);
		await expect(compAnalyzer.locators.emptyWeaponSlots).toHaveCount(4);

		await compAnalyzer.selectWeapon(40);
		await compAnalyzer.selectWeapon(50);
		await compAnalyzer.selectWeapon(60);
		await compAnalyzer.selectWeapon(70);

		// a full comp keeps the grid open but disables picking more
		await expect(compAnalyzer.locators.categorizationToggle).toBeVisible();
		await expect(compAnalyzer.weaponButton(80)).toBeDisabled();

		await expect(compAnalyzer.selectedWeapon(3)).toContainText(
			"Splattershot Pro",
		);

		await compAnalyzer.reload();

		await expect(compAnalyzer.selectedWeapon(0)).toContainText("Splattershot");
		await expect(compAnalyzer.selectedWeapon(1)).toContainText(".52 Gal");
		await expect(compAnalyzer.selectedWeapon(2)).toContainText("N-ZAP '85");
		await expect(compAnalyzer.selectedWeapon(3)).toContainText(
			"Splattershot Pro",
		);
	});

	test("regroups the weapon grid by sub or special and keeps the choice over a reload", async ({
		page,
	}) => {
		const compAnalyzer = new CompAnalyzerPage(page);
		await compAnalyzer.goto();

		await expect(compAnalyzer.categorizationRadio("category")).toBeChecked();
		await expect(compAnalyzer.weaponGroupHeading("shooters")).toBeVisible();
		await expect(compAnalyzer.weaponGroupHeading("Splat Bomb")).toBeHidden();

		await compAnalyzer.selectCategorization("special");
		await expect(compAnalyzer.weaponGroupHeading("Trizooka")).toBeVisible();
		await expect(compAnalyzer.weaponGroupHeading("shooters")).toBeHidden();

		await compAnalyzer.toggleWeaponGrid();
		await expect(compAnalyzer.locators.categorizationToggle).toBeHidden();
		await expect(compAnalyzer.weaponButton(40)).toBeHidden();

		await compAnalyzer.toggleWeaponGrid();
		await expect(compAnalyzer.weaponButton(40)).toBeVisible();

		await compAnalyzer.selectCategorization("sub");
		await expect(compAnalyzer.weaponGroupHeading("Splat Bomb")).toBeVisible();
		await expect(compAnalyzer.weaponGroupHeading("Trizooka")).toBeHidden();

		await compAnalyzer.reload();

		await expect(compAnalyzer.categorizationRadio("sub")).toBeChecked();
		await expect(compAnalyzer.weaponGroupHeading("Splat Bomb")).toBeVisible();
	});

	test("shows damage combos and ranges once weapons are picked and collapses the combos", async ({
		page,
	}) => {
		const compAnalyzer = new CompAnalyzerPage(page);
		await compAnalyzer.goto();

		const damageCombos = compAnalyzer.damageCombos;

		await expect(damageCombos.root).not.toBeVisible();
		await expect(compAnalyzer.locators.rangeVisualization).not.toBeVisible();

		// 210 is a blaster, which has range data
		await compAnalyzer.selectWeapon(40);
		await compAnalyzer.selectWeapon(210);

		await expect(damageCombos.root).toBeVisible();
		await expect(compAnalyzer.locators.rangeVisualization).toBeVisible();

		await expect(damageCombos.locators.content).toBeVisible();

		await damageCombos.toggleCollapsed();
		await expect(damageCombos.locators.content).toBeHidden();
		await expect(compAnalyzer.locators.rangeVisualization).toBeVisible();

		await damageCombos.toggleCollapsed();
		await expect(damageCombos.locators.content).toBeVisible();
	});

	test("enemy ability sliders change the damage combos and a damage source can be filtered out and restored", async ({
		page,
	}) => {
		const compAnalyzer = new CompAnalyzerPage(page);
		await compAnalyzer.goto();

		// Splattershot Jr. has Splat Bomb sub
		await compAnalyzer.selectWeapon(10);
		await compAnalyzer.selectWeapon(40);

		const damageCombos = compAnalyzer.damageCombos;
		await expect(damageCombos.locators.damageValues.first()).toBeVisible();

		await test.step("Sub Defense Up lowers the sub weapon damage", async () => {
			const damageValuesWithoutSubDefense =
				await damageCombos.damageValuesText();

			await damageCombos.locators.subDefenseSlider.fill("57");
			await expect
				.poll(() => damageCombos.damageValuesText())
				.not.toBe(damageValuesWithoutSubDefense);

			await damageCombos.locators.subDefenseSlider.fill("0");
			await expect
				.poll(() => damageCombos.damageValuesText())
				.toBe(damageValuesWithoutSubDefense);
		});

		await test.step("Ink Resistance Up makes enemy ink take longer to finish a combo", async () => {
			const shortestWithoutResistance =
				await damageCombos.shortestInkTimeFrames();
			if (shortestWithoutResistance === null) {
				throw new Error("Expected a combo that enemy ink finishes");
			}

			await damageCombos.locators.inkResistanceSlider.fill("57");
			await expect
				.poll(() => damageCombos.shortestInkTimeFrames())
				.toBeGreaterThan(shortestWithoutResistance);
		});

		await test.step("A filtered out damage source is listed and can be restored", async () => {
			await expect(damageCombos.locators.filteredItems).toHaveCount(0);

			const damageType = await damageCombos.filterOutFirstDamageType();
			expect(damageType).not.toBe("");

			await expect(damageCombos.locators.filteredItems).toHaveCount(1);
			await expect(damageCombos.locators.filteredItems).toContainText(
				damageType,
			);

			await damageCombos.locators.filteredItems.click();
			await expect(damageCombos.locators.filteredItems).toHaveCount(0);
		});
	});
});
