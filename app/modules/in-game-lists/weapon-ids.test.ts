import { describe, expect, test } from "vitest";
import {
	kitSiblingIds,
	weaponIdToArrayWithAlts,
	weaponIdToBaseWeaponId,
} from "./weapon-ids";

describe("weaponIdToArrayWithAlts", () => {
	test("handles weapon id without alts", () => {
		const id = 0;
		const result = weaponIdToArrayWithAlts(id);
		expect(result).toEqual([0]);
	});

	test("handles weapon id with alts", () => {
		const id = 40;
		const result = weaponIdToArrayWithAlts(id);
		expect(result).toEqual([40, 45, 47]);
	});

	test("handles alt weapon id", () => {
		const id = 45;
		const result = weaponIdToArrayWithAlts(id);
		expect(result).toEqual([40, 45, 47]);
	});

	test("handles weapon id with only one alt", () => {
		const id = 200;
		const result = weaponIdToArrayWithAlts(id);
		expect(result).toEqual([200, 205]);
	});
});

describe("weaponIdToBaseWeaponId()", () => {
	test("returns correct IDs for 2nd & 3rd kit", () => {
		expect(weaponIdToBaseWeaponId(210)).toBe(210);
		expect(weaponIdToBaseWeaponId(211)).toBe(210);
		expect(weaponIdToBaseWeaponId(212)).toBe(210);
	});

	test("returns correct ID for alt kits", () => {
		expect(weaponIdToBaseWeaponId(45)).toBe(40);
		expect(weaponIdToBaseWeaponId(47)).toBe(40);
	});
});

describe("kitSiblingIds", () => {
	test.each([
		{ why: "base weapon", weaponId: 40 },
		{ why: "alt kit", weaponId: 41 },
		{ why: "alt skin", weaponId: 45 },
	] as const)(
		"lists the kits without alt skins from the $why",
		({ weaponId }) => {
			expect(kitSiblingIds(weaponId)).toEqual([40, 41, 42]);
		},
	);

	test("includes alt skins with withAltSkins", () => {
		expect(kitSiblingIds(41, { withAltSkins: true })).toEqual([
			40, 41, 42, 45, 46, 47, 48,
		]);
	});
});
