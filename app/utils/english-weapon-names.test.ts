import { describe, expect, test } from "vitest";
import type { AnyWeapon } from "~/features/build-analyzer/analyzer-types";
import englishWeaponNames from "../../locales/en/weapons.json";
import { englishWeaponName, weaponSlug } from "./english-weapon-names";
import { mySlugify } from "./slugify";

describe("weaponSlug", () => {
	test.each<{ weapon: AnyWeapon; expected: string }>([
		{ weapon: { type: "MAIN", id: 0 }, expected: "sploosh-o-matic" },
		{ weapon: { type: "SUB", id: 0 }, expected: "splat-bomb" },
		{ weapon: { type: "SPECIAL", id: 1 }, expected: "trizooka" },
	])("$weapon.type weapon", ({ weapon, expected }) => {
		expect(weaponSlug(weapon)).toBe(expected);
	});

	test("is what mySlugify makes of every weapon's name", () => {
		for (const [key, name] of Object.entries(englishWeaponNames)) {
			const [type, id] = key.split("_");
			const weapon = { type, id: Number(id) } as AnyWeapon;

			expect(weaponSlug(weapon)).toBe(mySlugify(name));
		}
	});
});

describe("englishWeaponName", () => {
	test("names the weapon in English", () => {
		expect(englishWeaponName({ type: "MAIN", id: 40 })).toBe("Splattershot");
	});
});
