import { expect, test } from "./helpers/playwright";
import { ObjectDamageCalculatorPage } from "./pages/object-damage-calculator/object-damage-calculator-page";

test.describe("Object Damage Calculator", () => {
	test("the minimum damage is lower than the maximum and takes more hits to destroy", async ({
		page,
	}) => {
		const calculator = new ObjectDamageCalculatorPage(page);
		await calculator.goto();
		await calculator.pickWeapon("Sploosh-o-matic");

		const hitPoints = await calculator.numberOf(calculator.hitPoints());
		const maxDamage = await calculator.numberOf(calculator.damage());
		const hitsWithMaxDamage = await calculator.numberOf(
			calculator.hitsToDestroy(),
		);

		expect(maxDamage).toBeGreaterThan(0);
		expect(hitsWithMaxDamage).toBe(Math.ceil(hitPoints / maxDamage));

		await calculator.selectDamageType("NORMAL_MIN");

		await expect
			.poll(() => calculator.numberOf(calculator.damage()))
			.toBeLessThan(maxDamage);
		await expect
			.poll(() => calculator.numberOf(calculator.hitsToDestroy()))
			.toBeGreaterThan(hitsWithMaxDamage);
		await expect(calculator.hitPoints()).toHaveText(String(hitPoints));
	});

	test("changing the weapon changes the damage and the weapon is kept over a reload", async ({
		page,
	}) => {
		const calculator = new ObjectDamageCalculatorPage(page);
		await calculator.goto();
		await calculator.pickWeapon("Sploosh-o-matic");
		await expect(calculator.weaponHeading("Sploosh-o-matic")).toBeVisible();

		const splooshDamage = await calculator.damage().innerText();

		await calculator.changeWeapon("Luna Blaster");

		await expect(calculator.weaponHeading("Luna Blaster")).toBeVisible();
		await expect(calculator.damage().first()).not.toHaveText(splooshDamage);
		const lunaBlasterDamage = await calculator.damage().first().innerText();

		await calculator.reload();

		await expect(calculator.weaponHeading("Luna Blaster")).toBeVisible();
		await expect(calculator.damage().first()).toHaveText(lunaBlasterDamage);
	});

	test("a multi-shot weapon's damage drops to a single shot's when the multiplier is switched off", async ({
		page,
	}) => {
		const calculator = new ObjectDamageCalculatorPage(page);
		await calculator.goto();
		await calculator.pickWeapon("Tri-Stringer");

		const damage = calculator.damage().first();
		const damageOfAllShots = await calculator.numberOf(damage);
		expect(damageOfAllShots).toBeGreaterThan(0);

		await calculator.setMultiplier(false);

		await expect
			.poll(() => calculator.numberOf(damage))
			.toBeLessThan(damageOfAllShots);
	});

	test("ability points raise the hit points of the objects they affect", async ({
		page,
	}) => {
		const calculator = new ObjectDamageCalculatorPage(page);
		await calculator.goto();
		await calculator.pickWeapon("Sploosh-o-matic");

		const crabTankHitPoints = await calculator.hitPoints().innerText();
		const splashWallHitPoints = await calculator.numberOf(
			calculator.hitPoints("Wsb_Shield"),
		);

		await calculator.selectAbilityPoints(10);

		await expect
			.poll(() => calculator.numberOf(calculator.hitPoints("Wsb_Shield")))
			.toBeGreaterThan(splashWallHitPoints);
		// Crab Tank doesn't gain HP from ability points
		await expect(calculator.hitPoints()).toHaveText(crabTankHitPoints);
	});

	test("picks a sub weapon from its own category", async ({ page }) => {
		const calculator = new ObjectDamageCalculatorPage(page);
		await calculator.goto();
		await calculator.pickWeapon("Splat Bomb");

		await expect(calculator.weaponHeading("Splat Bomb")).toBeVisible();
		await expect(calculator.damage().first()).toBeVisible();
	});
});
