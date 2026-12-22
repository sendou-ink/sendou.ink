import { describe, expect, test } from "vitest";
import type { BuildAbilitiesTuple } from "~/modules/in-game-lists/types";
import * as BuildAbilities from "./BuildAbilities";

describe("BuildAbilities.sort", () => {
	test("reorders stackable main abilities into canonical order", () => {
		const input: BuildAbilitiesTuple = [
			["ISM", "SS", "SS", "SS"],
			["SSU", "SS", "SS", "SS"],
			["QR", "SS", "SS", "SS"],
		];

		expect(BuildAbilities.sort(input)).toEqual([
			["QR", "SS", "SS", "SS"],
			["SSU", "SS", "SS", "SS"],
			["ISM", "SS", "SS", "SS"],
		]);
	});

	test("keeps main-only abilities in their row while sorting stackable mains", () => {
		const input: BuildAbilitiesTuple = [
			["LDE", "QR", "QR", "QR"],
			["SSU", "QR", "QR", "QR"],
			["ISM", "QR", "QR", "QR"],
		];

		expect(BuildAbilities.sort(input)).toEqual([
			["LDE", "QR", "QR", "QR"],
			["SSU", "QR", "QR", "QR"],
			["ISM", "QR", "QR", "QR"],
		]);
	});

	test("groups scattered sub abilities by frequency", () => {
		const input: BuildAbilitiesTuple = [
			["OG", "SPU", "ISS", "QR"],
			["NS", "SPU", "ISS", "SPU"],
			["SJ", "SPU", "ISS", "SPU"],
		];

		expect(BuildAbilities.sort(input)).toEqual([
			["OG", "SPU", "SPU", "SPU"],
			["NS", "ISS", "ISS", "ISS"],
			["SJ", "SPU", "SPU", "QR"],
		]);
	});

	test("aligns sub rows with mains when two rows want each other's subs", () => {
		const input: BuildAbilitiesTuple = [
			["SSU", "ISM", "ISM", "ISM"],
			["ISM", "SSU", "SSU", "SSU"],
			["SJ", "QSJ", "QSJ", "QSJ"],
		];

		expect(BuildAbilities.sort(input)).toEqual([
			["SSU", "SSU", "SSU", "SSU"],
			["ISM", "ISM", "ISM", "ISM"],
			["SJ", "QSJ", "QSJ", "QSJ"],
		]);
	});

	test("keeps the sub abilities doubled by Ability Doubler in its row", () => {
		const input: BuildAbilitiesTuple = [
			["ISM", "ISM", "ISM", "ISM"],
			["AD", "SSU", "SSU", "SSU"],
			["SJ", "ISM", "ISM", "ISM"],
		];

		expect(BuildAbilities.sort(input)).toEqual(input);
	});

	test("sorts the other rows' sub abilities around an Ability Doubler row", () => {
		const input: BuildAbilitiesTuple = [
			["CB", "QR", "SSU", "QR"],
			["AD", "ISM", "SS", "ISM"],
			["SJ", "SSU", "QR", "SSU"],
		];

		expect(BuildAbilities.sort(input)).toEqual([
			["CB", "SSU", "SSU", "SSU"],
			["AD", "ISM", "ISM", "SS"],
			["SJ", "QR", "QR", "QR"],
		]);
	});
});

describe("BuildAbilities.pointSums", () => {
	test("sums 10 AP per main slot and 3 per sub slot", () => {
		const sums = BuildAbilities.pointSums([
			["ISM", "ISM", "ISS", "ISS"],
			["ISS", "ISM", "ISS", "ISM"],
			["ISM", "ISM", "ISM", "ISM"],
		]);

		expect(new Map(sums)).toEqual(
			new Map([
				["ISM", 38],
				["ISS", 19],
			]),
		);
	});

	test("doubles the subs of an Ability Doubler gear", () => {
		const sums = BuildAbilities.pointSums([
			["ISM", "SS", "SS", "SS"],
			["AD", "ISM", "ISM", "ISM"],
			["SS", "SS", "SS", "SS"],
		]);

		expect(new Map(sums).get("ISM")).toBe(10 + 3 * 6);
	});

	test("counts main-only abilities as 10 AP", () => {
		const sums = BuildAbilities.pointSums([
			["LDE", "SS", "SS", "SS"],
			["SS", "SS", "SS", "SS"],
			["SS", "SS", "SS", "SS"],
		]);

		expect(new Map(sums).get("LDE")).toBe(10);
	});
});

describe("BuildAbilities.signature", () => {
	test("lists the AP sums, the most AP first", () => {
		expect(
			BuildAbilities.signature([
				["ISM", "ISM", "ISS", "ISS"],
				["ISS", "ISM", "ISS", "ISM"],
				["ISM", "ISM", "ISM", "ISM"],
			]),
		).toBe("ISM_38,ISS_19");
	});

	test("is the same for builds reaching the same AP through different slots", () => {
		expect(
			BuildAbilities.signature([
				["SSU", "QR", "QR", "QR"],
				["QR", "SSU", "SSU", "SSU"],
				["SS", "SS", "SS", "SS"],
			]),
		).toBe(
			BuildAbilities.signature([
				["QR", "SSU", "SSU", "SSU"],
				["SSU", "QR", "QR", "QR"],
				["SS", "SS", "SS", "SS"],
			]),
		);
	});

	test("tells apart builds differing only by a main-only ability", () => {
		expect(
			BuildAbilities.signature([
				["LDE", "SS", "SS", "SS"],
				["SS", "SS", "SS", "SS"],
				["SS", "SS", "SS", "SS"],
			]),
		).not.toBe(
			BuildAbilities.signature([
				["OG", "SS", "SS", "SS"],
				["SS", "SS", "SS", "SS"],
				["SS", "SS", "SS", "SS"],
			]),
		);
	});

	test("orders abilities with equal AP alphabetically", () => {
		expect(
			BuildAbilities.signature([
				["SSU", "SSU", "SSU", "SSU"],
				["QR", "QR", "QR", "QR"],
				["ISM", "ISM", "ISM", "ISM"],
			]),
		).toBe("ISM_19,QR_19,SSU_19");
	});
});

describe("BuildAbilities.parseSignature", () => {
	test("reads back the AP of each ability a signature was made of", () => {
		const abilities: BuildAbilitiesTuple = [
			["LDE", "SS", "SS", "SS"],
			["ISM", "SS", "SS", "SS"],
			["AD", "QR", "QR", "QR"],
		];

		const parsed = BuildAbilities.parseSignature(
			BuildAbilities.signature(abilities),
		);

		expect(
			parsed.map(({ ability, abilityPoints }) => [ability, abilityPoints]),
		).toEqual(expect.arrayContaining(BuildAbilities.pointSums(abilities)));
		expect(parsed).toHaveLength(BuildAbilities.pointSums(abilities).length);
	});
});
