import { describe, expect, test } from "vitest";
import { DEFAULT_TIERS } from "../tier-list-maker-constants";
import type { TierListItem } from "../tier-list-maker-schemas";
import { TierList } from "./TierList";

const splattershot: TierListItem = { type: "main-weapon", id: 40 };
const splatRoller: TierListItem = { type: "main-weapon", id: 1010 };
const splatCharger: TierListItem = { type: "main-weapon", id: 2010 };

describe("TierList", () => {
	test("has the default tiers with nothing placed by default", () => {
		const list = new TierList();

		expect(list.tiers).toEqual(DEFAULT_TIERS);
		expect(list.hasItems()).toBe(false);
	});

	test("changes leave the data it was made of as it was", () => {
		const list = new TierList();

		list.addTier("tier-new");
		list.updateTier("tier-s", { name: "Best" });

		expect(DEFAULT_TIERS).toHaveLength(7);
		expect(DEFAULT_TIERS[0].name).toBe("S");
	});
});

describe("TierList.hasItems", () => {
	test.each<{
		why: string;
		tierItems: Record<string, TierListItem[]>;
		expected: boolean;
	}>([
		{ why: "no tier has items", tierItems: {}, expected: false },
		{
			why: "the tiers are empty",
			tierItems: { "tier-a": [] },
			expected: false,
		},
		{
			why: "a tier has an item",
			tierItems: { "tier-a": [], "tier-b": [splattershot] },
			expected: true,
		},
	])("$why -> $expected", ({ tierItems, expected }) => {
		expect(makeList(tierItems).hasItems()).toBe(expected);
	});
});

describe("TierList.itemsIn", () => {
	test("lists the items of the tier left to right", () => {
		const list = makeList({ "tier-a": [splattershot, splatRoller] });

		expect(list.itemsIn("tier-a")).toEqual([splattershot, splatRoller]);
	});

	test("is empty for a tier nothing was placed in", () => {
		expect(makeList().itemsIn("tier-b")).toEqual([]);
	});
});

describe("TierList.tierOf", () => {
	test("finds the tier the item is placed in", () => {
		const list = makeList({ "tier-b": [splattershot] });

		expect(list.tierOf(splattershot)).toBe("tier-b");
	});

	test("returns null for an item in the pool", () => {
		expect(makeList().tierOf(splattershot)).toBeNull();
	});

	test("tells duplicates apart by their nth", () => {
		const list = makeList({
			"tier-a": [splattershot],
			"tier-b": [{ ...splattershot, nth: 1 }],
		});

		expect(list.tierOf({ ...splattershot, nth: 1 })).toBe("tier-b");
	});
});

describe("TierList.addItem", () => {
	test("appends the item to the end of the tier", () => {
		const list = makeList({ "tier-a": [splattershot] });

		list.addItem("tier-a", splatRoller);

		expect(list.itemsIn("tier-a")).toEqual([splattershot, splatRoller]);
	});

	test("starts the items of a tier nothing was placed in yet", () => {
		const list = makeList();

		list.addItem("tier-b", splattershot);

		expect(list.itemsIn("tier-b")).toEqual([splattershot]);
	});

	test("does nothing when the tier does not exist", () => {
		const list = makeList();

		list.addItem("tier-missing", splattershot);

		expect(list.hasItems()).toBe(false);
	});
});

describe("TierList.moveItem", () => {
	test("puts an item from the pool in the place of the item it is over", () => {
		const list = makeList({ "tier-a": [splatRoller, splatCharger] });

		list.moveItem({
			item: splattershot,
			toTierId: "tier-a",
			overItem: splatCharger,
		});

		expect(list.itemsIn("tier-a")).toEqual([
			splatRoller,
			splattershot,
			splatCharger,
		]);
	});

	test("puts the item right after the item it is over with insertAfterOverItem", () => {
		const list = makeList({ "tier-a": [splatRoller, splatCharger] });

		list.moveItem({
			item: splattershot,
			toTierId: "tier-a",
			overItem: splatRoller,
			insertAfterOverItem: true,
		});

		expect(list.itemsIn("tier-a")).toEqual([
			splatRoller,
			splattershot,
			splatCharger,
		]);
	});

	test("takes the item out of the tier it was in", () => {
		const list = makeList({ "tier-a": [splattershot, splatRoller] });

		list.moveItem({ item: splattershot, toTierId: "tier-b", overItem: null });

		expect(list.itemsIn("tier-a")).toEqual([splatRoller]);
		expect(list.itemsIn("tier-b")).toEqual([splattershot]);
	});

	test("appends the item when the item it is over is not in the tier", () => {
		const list = makeList({ "tier-b": [splatRoller] });

		list.moveItem({
			item: splattershot,
			toTierId: "tier-b",
			overItem: splatCharger,
		});

		expect(list.itemsIn("tier-b")).toEqual([splatRoller, splattershot]);
	});
});

describe("TierList.reorderItem", () => {
	test("moves the item to the place of the other item of its tier", () => {
		const list = makeList({
			"tier-a": [splattershot, splatRoller, splatCharger],
		});

		list.reorderItem(splattershot, splatCharger);

		expect(list.itemsIn("tier-a")).toEqual([
			splatRoller,
			splatCharger,
			splattershot,
		]);
	});

	test("does nothing when the items are in different tiers", () => {
		const list = makeList({
			"tier-a": [splattershot],
			"tier-b": [splatRoller],
		});

		list.reorderItem(splattershot, splatRoller);

		expect(list.itemsIn("tier-a")).toEqual([splattershot]);
		expect(list.itemsIn("tier-b")).toEqual([splatRoller]);
	});
});

describe("TierList.removeItem", () => {
	test("takes the item out of its tier", () => {
		const list = makeList({ "tier-a": [splattershot, splatRoller] });

		list.removeItem(splattershot);

		expect(list.itemsIn("tier-a")).toEqual([splatRoller]);
	});

	test("leaves the other copies of a duplicated item", () => {
		const copy = { ...splattershot, nth: 1 };
		const list = makeList({ "tier-a": [splattershot, copy] });

		list.removeItem(splattershot);

		expect(list.itemsIn("tier-a")).toEqual([copy]);
	});
});

describe("TierList.addTier", () => {
	test("adds an empty grey tier named New to the bottom", () => {
		const list = makeList();

		list.addTier("tier-new");

		expect(list.tiers.at(-1)).toEqual({
			id: "tier-new",
			name: "New",
			color: "#888888",
		});
		expect(list.tiers).toHaveLength(3);
	});
});

describe("TierList.removeTier", () => {
	test("deletes the tier and puts its items back in the pool", () => {
		const list = makeList({ "tier-a": [splattershot] });

		list.removeTier("tier-a");

		expect(list.tiers.map((tier) => tier.id)).toEqual(["tier-b"]);
		expect(list.tierOf(splattershot)).toBeNull();
	});
});

describe("TierList.updateTier", () => {
	test("renames and recolors only the given tier", () => {
		const list = makeList();

		list.updateTier("tier-a", { name: "Best", color: "#4169e1" });

		expect(list.tiers).toEqual([
			{ id: "tier-a", name: "Best", color: "#4169e1" },
			{ id: "tier-b", name: "B", color: "#000000" },
		]);
	});

	test("keeps the fields not given", () => {
		const list = makeList();

		list.updateTier("tier-a", { name: "Best" });

		expect(list.tiers[0].color).toBe("#ffffff");
	});
});

describe("TierList.moveTier", () => {
	test("moves the tier to the place of the other, shifting the ones in between", () => {
		const list = new TierList();

		list.moveTier("tier-s", "tier-b");

		expect(list.tiers.map((tier) => tier.id)).toEqual([
			"tier-a",
			"tier-b",
			"tier-s",
			"tier-c",
			"tier-d",
			"tier-e",
			"tier-f",
		]);
	});

	test.each([
		{ why: "onto itself", over: "tier-a" },
		{ why: "onto a tier that does not exist", over: "tier-missing" },
	])("does nothing when moved $why", ({ over }) => {
		const list = makeList();

		list.moveTier("tier-a", over);

		expect(list.tiers.map((tier) => tier.id)).toEqual(["tier-a", "tier-b"]);
	});
});

function makeList(tierItems: Record<string, TierListItem[]> = {}) {
	return new TierList({
		tiers: [
			{ id: "tier-a", name: "A", color: "#ffffff" },
			{ id: "tier-b", name: "B", color: "#000000" },
		],
		tierItems,
	});
}
