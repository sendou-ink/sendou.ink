import { describe, expect, test } from "vitest";
import { mainWeaponParams } from "~/features/build-analyzer/core/utils";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import {
	TORPEDO_ID,
	weaponCategories,
	weaponIdToBaseWeaponId,
} from "~/modules/in-game-lists/weapon-ids";
import {
	LETHAL_DAMAGE,
	MAX_COMBO_SEARCH_HITS,
	MAX_COMBO_SEARCH_RESULTS,
} from "../comp-analyzer-constants";
import * as ComboSearch from "./ComboSearch";

const DAMAGE_TAKEN = 70;

describe("ComboSearch.search", () => {
	test.each(["MAIN", "SUB", "SPECIAL"] as const)(
		"%s results finish the target in the fewest hits, within the hit limit",
		(weaponType) => {
			const missingDamage = LETHAL_DAMAGE - DAMAGE_TAKEN;
			const results = ComboSearch.search(DAMAGE_TAKEN, weaponType);

			expect(results.length).toBeGreaterThan(0);
			for (const result of results) {
				expect(result.weapon.type).toBe(weaponType);
				expect(result.hitCount).toBeLessThanOrEqual(MAX_COMBO_SEARCH_HITS);
				expect(result.minDamageValue * result.hitCount).toBeGreaterThanOrEqual(
					missingDamage,
				);
				expect(result.minDamageValue * (result.hitCount - 1)).toBeLessThan(
					missingDamage,
				);
			}
		},
	);

	test("lists fewer hits first, then lower damage", () => {
		const results = ComboSearch.search(DAMAGE_TAKEN, "MAIN");

		for (const [index, result] of results.slice(1).entries()) {
			const previous = results[index];
			expect(
				previous.hitCount < result.hitCount ||
					(previous.hitCount === result.hitCount &&
						previous.minDamageValue <= result.minDamageValue),
			).toBe(true);
		}
	});

	test.each([10, 50, 70])(
		"leaves out damages that splat on their own, even over several hits (damage taken %i)",
		(damageTaken) => {
			const results = ComboSearch.search(damageTaken, "MAIN");

			expect(results.length).toBeGreaterThan(0);
			for (const result of results) {
				expect(result.minDamageValue * result.hitCount).toBeLessThan(
					LETHAL_DAMAGE,
				);
			}
		},
	);

	test("lists a sub weapon's damage once, however many main weapons carry it", () => {
		const results = ComboSearch.search(50, "SUB");
		const keys = results.map(
			(r) => `${r.weapon.id}-${r.damageType}-${r.damageValue}`,
		);

		expect(new Set(keys).size).toBe(keys.length);
	});

	test.each([
		["SPECIAL_TICK", "SPECIAL"],
		["SPECIAL_INHALE", "SPECIAL"],
		["ROLL_OVER", "MAIN"],
		["MAX_CHARGE", "MAIN"],
	] as const)("leaves out %s damage", (damageType, weaponType) => {
		const results = ComboSearch.search(10, weaponType);

		expect(results.length).toBeGreaterThan(0);
		expect(results.map((r) => r.damageType)).not.toContain(damageType);
	});

	test("caps the list at the result limit", () => {
		const results = ComboSearch.search(30, "MAIN");

		expect(results.length).toBeLessThanOrEqual(MAX_COMBO_SEARCH_RESULTS);
	});

	test("lists only the base kit of a main weapon", () => {
		const results = ComboSearch.search(DAMAGE_TAKEN, "MAIN");

		for (const result of results) {
			expect(weaponIdToBaseWeaponId(result.weapon.id as MainWeaponId)).toBe(
				result.weapon.id,
			);
		}
	});

	test("Sub Defense Up lowers sub weapon damages", () => {
		const withoutDefense = ComboSearch.search(DAMAGE_TAKEN, "SUB");
		const withDefense = ComboSearch.search(DAMAGE_TAKEN, "SUB", 30);

		const highestDamageOf = (
			results: typeof withDefense,
			id: number,
			type: string,
		) => {
			const damages = results
				.filter((r) => r.weapon.id === id && r.damageType === type)
				.map((r) => r.damageValue);

			return damages.length === 0 ? undefined : Math.max(...damages);
		};

		const shared = withoutDefense.flatMap((result) => {
			const base = highestDamageOf(
				withoutDefense,
				result.weapon.id,
				result.damageType,
			);
			const reduced = highestDamageOf(
				withDefense,
				result.weapon.id,
				result.damageType,
			);
			return base === undefined || reduced === undefined
				? []
				: [[base, reduced]];
		});

		expect(shared.length).toBeGreaterThan(0);
		for (const [base, reduced] of shared) {
			expect(reduced).toBeLessThanOrEqual(base);
		}
		expect(shared.some(([base, reduced]) => reduced < base)).toBe(true);
	});

	test.each(["MAIN", "SPECIAL"] as const)(
		"Sub Defense Up leaves %s damages as they are",
		(weaponType) => {
			expect(ComboSearch.search(DAMAGE_TAKEN, weaponType, 30)).toEqual(
				ComboSearch.search(DAMAGE_TAKEN, weaponType),
			);
		},
	);
});

const allWeaponIds = weaponCategories.flatMap(
	(category) => category.weaponIds,
) as MainWeaponId[];

describe("ComboSearch.search splash ranges", () => {
	test.each(["MAIN", "SUB", "SPECIAL"] as const)(
		"%s results never have a lowest damage above the highest",
		(weaponType) => {
			for (const result of ComboSearch.search(DAMAGE_TAKEN, weaponType)) {
				expect(result.minDamageValue).toBeLessThanOrEqual(result.damageValue);
			}
		},
	);

	test("a splash is a range of damages", () => {
		const results = ComboSearch.search(30, "SUB");

		expect(results.some((r) => r.minDamageValue < r.damageValue)).toBe(true);
	});
});

describe("ComboSearch.suggestions", () => {
	const baseWeaponId = allWeaponIds[0];
	const kitVariantId = allWeaponIds.find(
		(id) => weaponIdToBaseWeaponId(id) !== id,
	) as MainWeaponId;
	const kitBaseId = weaponIdToBaseWeaponId(kitVariantId);

	test("is empty without weapons", () => {
		expect(ComboSearch.suggestions([])).toEqual([]);
	});

	test("lists mains, then subs, then specials", () => {
		const order = { MAIN: 0, SUB: 1, SPECIAL: 2 };
		const types = ComboSearch.suggestions(allWeaponIds.slice(0, 3)).map(
			(suggestion) => order[suggestion.weaponType],
		);

		expect(types).toEqual([...types].sort((a, b) => a - b));
	});

	test("lists a weapon's highest damage first", () => {
		const mainDamages = ComboSearch.suggestions([baseWeaponId])
			.filter((suggestion) => suggestion.weaponType === "MAIN")
			.map((suggestion) => suggestion.damage);

		expect(mainDamages).toEqual([...mainDamages].sort((a, b) => b - a));
	});

	test("leaves out damages that splat on their own", () => {
		for (const suggestion of ComboSearch.suggestions(
			allWeaponIds.slice(0, 20),
		)) {
			expect(suggestion.damage).toBeLessThan(LETHAL_DAMAGE);
		}
	});

	test("leaves out the lowest damage types", () => {
		const types = ComboSearch.suggestions(allWeaponIds).map(
			(suggestion) => suggestion.damageType,
		);

		for (const type of ["NORMAL_MIN", "SPLASH_MIN", "SPECIAL_BULLET_MIN"]) {
			expect(types).not.toContain(type);
		}
	});

	test.each(["MAIN", "SUB", "SPECIAL"] as const)(
		"%s search leaves out the lowest damage types",
		(weaponType) => {
			for (const result of ComboSearch.search(DAMAGE_TAKEN, weaponType)) {
				expect([
					"NORMAL_MIN",
					"SECONDARY_MODE_MIN",
					"TURRET_MIN",
					"DIRECT_MIN",
					"DIRECT_SECONDARY_MIN",
					"SPLASH_MIN",
					"SPECIAL_SPLASH_MIN",
					"SPECIAL_BULLET_MIN",
				]).not.toContain(result.damageType);
			}
		},
	);

	test("lists a horizontal damage before an equal vertical one", () => {
		for (const weaponId of allWeaponIds) {
			const main = ComboSearch.suggestions([weaponId]).filter(
				(suggestion) => suggestion.weaponType === "MAIN",
			);

			for (const [index, vertical] of main.entries()) {
				if (!vertical.damageType.includes("VERTICAL")) continue;

				const horizontalAfter = main
					.slice(index + 1)
					.some(
						(other) =>
							other.damageType.includes("HORIZONTAL") &&
							other.damage === vertical.damage,
					);
				expect(horizontalAfter).toBe(false);
			}
		}
	});

	test("leaves out the splash of Torpedo", () => {
		const torpedoSplashes = ComboSearch.suggestions(allWeaponIds).filter(
			(s) =>
				s.weaponType === "SUB" &&
				s.damageType === "BOMB_NORMAL" &&
				mainWeaponParams(s.weaponIds[0]).subWeaponId === TORPEDO_ID,
		);

		expect(torpedoSplashes).toEqual([]);
	});

	test("lists the splash of a weapon as one range", () => {
		const splashTypes = ["DISTANCE", "SPLASH", "BOMB_NORMAL"];
		const all = ComboSearch.suggestions(allWeaponIds);

		expect(all.some((s) => s.minDamage < s.damage)).toBe(true);
		for (const suggestion of all) {
			expect(suggestion.minDamage).toBeLessThanOrEqual(suggestion.damage);
		}
		for (const weaponId of allWeaponIds) {
			const splashes = ComboSearch.suggestions([weaponId]).filter(
				(s) => s.weaponType === "MAIN" && splashTypes.includes(s.damageType),
			);
			expect(splashes.length).toBeLessThanOrEqual(1);
		}
	});

	test("lists a weapon picked twice once, as a main of both picks", () => {
		const once = ComboSearch.suggestions([baseWeaponId]);
		const twice = ComboSearch.suggestions([baseWeaponId, baseWeaponId]);

		expect(twice.length).toBe(once.length);
		for (const suggestion of twice) {
			expect(suggestion.weaponIds).toHaveLength(
				suggestion.weaponType === "MAIN" ? 2 : 1,
			);
		}
	});

	test("shares a main's suggestions between its kits", () => {
		const mains = ComboSearch.suggestions([kitBaseId, kitVariantId]).filter(
			(suggestion) => suggestion.weaponType === "MAIN",
		);

		expect(mains.length).toBeGreaterThan(0);
		for (const suggestion of mains) {
			expect(suggestion.weaponIds).toEqual([kitBaseId, kitVariantId]);
		}
	});
});
