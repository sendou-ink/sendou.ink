import { describe, expect, test } from "vitest";
import * as Series from "./Series";

describe("Series.findByEventName", () => {
	const series = [
		{ id: 1, substringMatches: ["low ink"] },
		{ id: 2, substringMatches: ["Swim Or Sink", "sos"] },
	];

	test.each([
		{ why: "lower-cased match", eventName: "Low Ink November", expected: 1 },
		{ why: "mixed-case match", eventName: "swim or sink 42", expected: 2 },
		{ why: "second substring", eventName: "SOS #12", expected: 2 },
		{ why: "no match", eventName: "In The Zone 40", expected: undefined },
	])("$why", ({ eventName, expected }) => {
		expect(Series.findByEventName({ series, eventName })?.id).toBe(expected);
	});

	const teacup = { id: 1, substringMatches: ["teacup"] };
	const teacupSpecials = { id: 2, substringMatches: ["teacup specials"] };

	test.each([
		{ why: "general series first", ordered: [teacup, teacupSpecials] },
		{ why: "specific series first", ordered: [teacupSpecials, teacup] },
	])(
		"picks the series with the longest matching substring ($why)",
		({ ordered }) => {
			expect(
				Series.findByEventName({
					series: ordered,
					eventName: "Teacup Specials #3",
				})?.id,
			).toBe(teacupSpecials.id);
			expect(
				Series.findByEventName({ series: ordered, eventName: "Teacup #48" })
					?.id,
			).toBe(teacup.id);
		},
	);

	test("picks the first series on a tie", () => {
		expect(
			Series.findByEventName({
				series: [
					{ id: 1, substringMatches: ["cup"] },
					{ id: 2, substringMatches: ["CUP"] },
				],
				eventName: "Teacup",
			})?.id,
		).toBe(1);
	});
});

describe("Series.eventNameFilter", () => {
	test.each([
		{
			why: "excludes a more specific series",
			series: { substringMatches: ["Teacup"] },
			organizationSeries: [
				{ substringMatches: ["teacup"] },
				{ substringMatches: ["Teacup Specials"] },
			],
			expected: { include: ["teacup"], exclude: ["teacup specials"] },
		},
		{
			why: "excludes nothing from the more specific series",
			series: { substringMatches: ["teacup specials"] },
			organizationSeries: [
				{ substringMatches: ["teacup"] },
				{ substringMatches: ["teacup specials"] },
			],
			expected: { include: ["teacup specials"], exclude: [] },
		},
		{
			why: "excludes nothing when the names don't overlap",
			series: { substringMatches: ["low ink"] },
			organizationSeries: [
				{ substringMatches: ["low ink"] },
				{ substringMatches: ["swim or sink", "sos"] },
			],
			expected: { include: ["low ink"], exclude: [] },
		},
		{
			why: "excludes nothing for a series with the same substring",
			series: { substringMatches: ["teacup"] },
			organizationSeries: [{ substringMatches: ["teacup"] }],
			expected: { include: ["teacup"], exclude: [] },
		},
	])("$why", ({ series, organizationSeries, expected }) => {
		expect(Series.eventNameFilter({ series, organizationSeries })).toEqual(
			expected,
		);
	});
});

describe("Series.matchesEventName", () => {
	const teacup = { substringMatches: ["teacup"] };
	const teacupSpecials = { substringMatches: ["teacup specials"] };
	const organizationSeries = [teacup, teacupSpecials];

	test.each([
		{ series: teacup, eventName: "Teacup #48", expected: true },
		{ series: teacup, eventName: "TEACUP SPECIALS #3", expected: false },
		{ series: teacupSpecials, eventName: "Teacup Specials #3", expected: true },
		{ series: teacupSpecials, eventName: "Teacup #48", expected: false },
	])(
		"$eventName in $series.substringMatches is $expected",
		({ series, eventName, expected }) => {
			expect(
				Series.matchesEventName({ series, organizationSeries, eventName }),
			).toBe(expected);
		},
	);
});
