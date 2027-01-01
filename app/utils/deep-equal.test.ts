import { describe, expect, test } from "vitest";
import { isDeepEqual } from "./deep-equal";

const instant = (milliseconds: number) =>
	Temporal.Instant.fromEpochMilliseconds(milliseconds);
const date = (day: number) => new Temporal.PlainDate(2027, 1, day);
const file = new File(["a"], "a.png");

const EQUAL: Array<[why: string, unknown, unknown]> = [
	["primitives", 1, 1],
	["NaN", Number.NaN, Number.NaN],
	["nested objects", { a: [{ b: 1 }] }, { a: [{ b: 1 }] }],
	["keys in another order", { a: 1, b: 2 }, { b: 2, a: 1 }],
	["an object without a prototype", Object.create(null), {}],
	["Maps", new Map([["a", { b: 1 }]]), new Map([["a", { b: 1 }]])],
	["Sets in another order", new Set([[1], [2]]), new Set([[2], [1]])],
	["Dates", new Date(1), new Date(1)],
	["RegExps", /a/g, /a/g],
	["Instants", instant(1), instant(1)],
	["nested Instants", { at: [instant(1)] }, { at: [instant(1)] }],
	[
		"Instants in a Set",
		new Set([{ at: instant(1) }]),
		new Set([{ at: instant(1) }]),
	],
	["PlainDates", date(1), date(1)],
	[
		"Durations",
		Temporal.Duration.from("PT1H"),
		Temporal.Duration.from({ hours: 1 }),
	],
	["the same file", { image: file }, { image: file }],
];

const NOT_EQUAL: Array<[why: string, unknown, unknown]> = [
	["a number and its text", 1, "1"],
	["null and an object", null, {}],
	["a missing key", { a: undefined }, { b: undefined }],
	["an extra key", { a: 1 }, { a: 1, b: 2 }],
	["an array and an object", [], {}],
	["an object and an array", {}, []],
	["arrays of another length", [1], [1, 2]],
	["Maps", new Map([["a", 1]]), new Map([["a", 2]])],
	["Sets", new Set([1, 2]), new Set([1, 3])],
	["Dates", new Date(1), new Date(2)],
	["RegExps", /a/g, /a/i],
	["Instants", instant(1), instant(2)],
	["nested Instants", { at: [instant(1)] }, { at: [instant(2)] }],
	["Instants in a Map", new Map([[1, instant(1)]]), new Map([[1, instant(2)]])],
	["PlainDates", date(1), date(2)],
	["an Instant and an object", instant(1), {}],
	["Temporal types", date(1), date(1).toPlainDateTime()],
	["Durations", Temporal.Duration.from("PT1H"), Temporal.Duration.from("PT2H")],
	["files", file, new File(["b"], "a.png")],
];

describe("isDeepEqual", () => {
	test.each(EQUAL)("%s are equal", (_why, data, other) => {
		expect(isDeepEqual(data, other)).toBe(true);
	});

	test.each(NOT_EQUAL)("%s are not equal", (_why, data, other) => {
		expect(isDeepEqual(data, other)).toBe(false);
	});
});
