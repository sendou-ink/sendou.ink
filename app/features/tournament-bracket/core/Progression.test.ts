import { describe, expect, test } from "vitest";
import * as Progression from "./Progression";
import { progressions } from "./tests/test-utils";

type BracketInput = Omit<
	Progression.InputBracket,
	"id" | "name" | "requiresCheckIn"
> & { name?: string };

const ROUND_ROBIN: BracketInput = { type: "round_robin", settings: {} };
const ROUND_ROBIN_OF_8: BracketInput = {
	type: "round_robin",
	settings: { teamsPerGroup: 8 },
};
const SINGLE_ELIMINATION: BracketInput = {
	type: "single_elimination",
	settings: {},
};
const DOUBLE_ELIMINATION: BracketInput = {
	type: "double_elimination",
	settings: {},
};
const SWISS: BracketInput = { type: "swiss", settings: {} };
const SWISS_EARLY_ADVANCE: BracketInput = {
	type: "swiss",
	settings: { advanceThreshold: 3 },
};

/** Fills in the ids and names `validatedBrackets` needs. Bracket N is referenced as source bracketId `"N"`. */
const getValidatedBrackets = (brackets: BracketInput[]) =>
	Progression.validatedBrackets(
		brackets.map((bracket, i) => ({
			id: String(i),
			name: bracket.name ?? `Bracket ${i + 1}`,
			requiresCheckIn: false,
			...bracket,
		})),
	);

/** A single elimination bracket taking `placements` from one source bracket. */
const getValidatedBracketsFromPlacements = (
	placements: string,
	source: BracketInput = ROUND_ROBIN,
) =>
	getValidatedBrackets([
		source,
		{
			type: "single_elimination",
			settings: {},
			sources: [{ bracketId: "0", placements }],
		},
	]);

const sortedBracketIdxs = (error: Progression.ValidationError) =>
	"bracketIdxs" in error ? error.bracketIdxs.toSorted((a, b) => a - b) : [];

const parsedBracket = (
	name: string,
	type: Progression.ParsedBracket["type"],
	sources?: Progression.DBSource[],
	settings: Progression.ParsedBracket["settings"] = {},
): Progression.ParsedBracket => ({
	name,
	type,
	settings,
	requiresCheckIn: false,
	sources,
});

/** Main bracket's eliminated teams get a second chance in a redemption bracket whose winner joins the finals. */
const REDEMPTION_FOR_ELIMINATED: Progression.ParsedBracket[] = [
	parsedBracket("Pools", "round_robin"),
	parsedBracket("Main", "single_elimination", [
		{ bracketIdx: 0, placements: [1, 2, 3, 4] },
	]),
	parsedBracket("Redemption", "single_elimination", [
		{ bracketIdx: 1, placements: [-1] },
	]),
	parsedBracket("Finals", "single_elimination", [
		{ bracketIdx: 2, placements: [1] },
		{ bracketIdx: 1, placements: [1, 2] },
	]),
];

describe("bracketsToValidationError - valid formats", () => {
	test.each([
		["SE", progressions.singleElimination],
		["RR->SE", progressions.roundRobinToSingleElimination],
		["low ink", progressions.lowInk],
		["many starter brackets", progressions.manyStartBrackets],
		["swiss (one group)", progressions.swissOneGroup],
		["a bracket with many source brackets", progressions.multiSourceTopCut],
	] as const)("accepts %s", (_, progression) => {
		expect(Progression.bracketsToValidationError(progression)).toBeNull();
	});
});

describe("bracketsToValidationError - many errors at once", () => {
	test.each([
		{
			why: "a loop before the duplicate name",
			progression: [
				parsedBracket("Same", "single_elimination", [
					{ bracketIdx: 1, placements: [1] },
				]),
				parsedBracket("Same", "single_elimination", [
					{ bracketIdx: 0, placements: [1] },
				]),
			],
			expected: { type: "CYCLIC_PROGRESSION", bracketIdxs: [0, 1] },
		},
		{
			why: "merging starting brackets before the duplicate name",
			progression: [
				parsedBracket("Same", "round_robin"),
				parsedBracket("Same", "round_robin"),
				parsedBracket("Finals", "single_elimination", [
					{ bracketIdx: 0, placements: [1] },
					{ bracketIdx: 1, placements: [1] },
				]),
			],
			expected: { type: "MERGED_STARTING_BRACKETS", bracketIdx: 2 },
		},
		{
			why: "the duplicate name before the missing one",
			progression: [
				parsedBracket("", "single_elimination"),
				parsedBracket("", "single_elimination"),
			],
			expected: { type: "DUPLICATE_BRACKET_NAME", bracketIdxs: [0, 1] },
		},
		{
			why: "too many placements before an earlier bracket's odd A/B divisions",
			progression: [
				parsedBracket("Groups", "round_robin", undefined, {
					hasAbDivisions: true,
					teamsPerGroup: 5,
				}),
				parsedBracket("Finals", "single_elimination", [
					{ bracketIdx: 0, placements: [1, 2, 3] },
				]),
			],
			expected: { type: "TOO_MANY_PLACEMENTS", bracketIdx: 1 },
		},
		{
			why: "the first of many brackets with the same error",
			progression: [
				parsedBracket("One", "single_elimination"),
				parsedBracket("Two", "swiss", undefined, { groupCount: 17 }),
				parsedBracket("Three", "single_elimination", undefined, {
					groupCount: 17,
				}),
				parsedBracket("Four", "double_elimination", undefined, {
					groupCount: 17,
				}),
			],
			expected: { type: "INVALID_GROUP_COUNT", bracketIdx: 2 },
		},
	])("reports $why", ({ progression, expected }) => {
		expect(Progression.bracketsToValidationError(progression)).toEqual(
			expected,
		);
	});
});

describe("validatedSources - placements parsing", () => {
	const PARSED: {
		why: string;
		placements: string;
		expected: Progression.DBSource;
		source?: BracketInput;
	}[] = [
		{
			why: "comma separated",
			placements: "1,2,3,4",
			expected: { bracketIdx: 0, placements: [1, 2, 3, 4] },
		},
		{
			why: "a range",
			placements: "1-4",
			expected: { bracketIdx: 0, placements: [1, 2, 3, 4] },
		},
		{
			why: "a mix of ranges and commas",
			placements: "1,2,3-4",
			expected: { bracketIdx: 0, placements: [1, 2, 3, 4] },
		},
		{
			why: "extra white space",
			placements: "1, 2, 3,4 ",
			expected: { bracketIdx: 0, placements: [1, 2, 3, 4] },
		},
		{
			why: "a range whose start and end are the same",
			placements: "1-1",
			expected: { bracketIdx: 0, placements: [1] },
		},
		{
			why: "negative placements",
			placements: "-1,-2",
			expected: { bracketIdx: 0, placements: [-1, -2] },
			source: DOUBLE_ELIMINATION,
		},
		{
			why: "empty placements from a Swiss bracket with early advance",
			placements: "",
			expected: { bracketIdx: 0, placements: [] },
			source: SWISS_EARLY_ADVANCE,
		},
		{
			why: "a lone rest placement",
			placements: "5+",
			expected: { bracketIdx: 0, placements: [5], rest: true },
			source: ROUND_ROBIN_OF_8,
		},
		{
			why: "rest from the first placement",
			placements: "1+",
			expected: { bracketIdx: 0, placements: [1], rest: true },
			source: ROUND_ROBIN_OF_8,
		},
		{
			why: "rest combined with explicit placements",
			placements: "1,2,3-4,5+",
			expected: { bracketIdx: 0, placements: [1, 2, 3, 4, 5], rest: true },
			source: ROUND_ROBIN_OF_8,
		},
		{
			why: "a range followed by rest, as a single element",
			placements: "1-5+",
			expected: { bracketIdx: 0, placements: [1, 2, 3, 4, 5], rest: true },
			source: ROUND_ROBIN_OF_8,
		},
	];

	test.each(PARSED)("parses $why", ({ placements, expected, source }) => {
		const result = getValidatedBracketsFromPlacements(
			placements,
			source,
		) as Progression.ParsedBracket[];

		expect(result[1].sources).toEqual([expected]);
	});

	const PARSE_ERRORS: {
		why: string;
		placements: string;
		source?: BracketInput;
	}[] = [
		{ why: "invalid characters", placements: "1st,2nd,3rd,4th" },
		{ why: "a zero placement", placements: "0", source: DOUBLE_ELIMINATION },
		{
			why: "a negative zero placement",
			placements: "-0",
			source: DOUBLE_ELIMINATION,
		},
		{
			why: "a range starting from zero",
			placements: "0-2",
			source: DOUBLE_ELIMINATION,
		},
		{ why: "empty placements from a non-Swiss bracket", placements: "" },
		{
			why: "empty placements from a Swiss bracket without early advance",
			placements: "",
			source: SWISS,
		},
		{
			why: "a reversed range",
			placements: "3-1",
			source: SWISS_EARLY_ADVANCE,
		},
		{
			why: "rest in a non-final position",
			placements: "5+,6",
			source: ROUND_ROBIN_OF_8,
		},
		{ why: "a double plus", placements: "5++", source: ROUND_ROBIN_OF_8 },
		{ why: "a lone plus", placements: "+", source: ROUND_ROBIN_OF_8 },
		{
			why: "rest on a zero placement",
			placements: "0+",
			source: ROUND_ROBIN_OF_8,
		},
		{
			why: "rest on a negative placement",
			placements: "-1+",
			source: DOUBLE_ELIMINATION,
		},
		{
			why: "a reversed range followed by rest",
			placements: "1-2,5-3+",
			source: ROUND_ROBIN_OF_8,
		},
	];

	test.each(PARSE_ERRORS)(
		"flags PLACEMENTS_PARSE_ERROR on $why",
		({ placements, source }) => {
			const error = getValidatedBracketsFromPlacements(
				placements,
				source,
			) as Progression.ValidationError;

			expect(error.type).toBe("PLACEMENTS_PARSE_ERROR");
		},
	);
});

describe('validatedSources - rest "N+" syntax', () => {
	test("round-trips lone rest via input format", () => {
		const validated = getValidatedBracketsFromPlacements(
			"5+",
			ROUND_ROBIN_OF_8,
		) as Progression.ParsedBracket[];
		const inputFormat = Progression.validatedBracketsToInputFormat(validated);
		expect(inputFormat[1].sources?.[0].placements).toBe("5+");
	});

	test("round-trips combined rest via input format", () => {
		const validated = getValidatedBracketsFromPlacements(
			"1,2,3-4,5+",
			ROUND_ROBIN_OF_8,
		) as Progression.ParsedBracket[];
		const inputFormat = Progression.validatedBracketsToInputFormat(validated);
		expect(inputFormat[1].sources?.[0].placements).toBe("1-4,5+");
	});

	test("destinationByPlacement routes placements beyond the rest threshold", () => {
		const validated = getValidatedBracketsFromPlacements(
			"5+",
			ROUND_ROBIN_OF_8,
		) as Progression.ParsedBracket[];
		expect(
			Progression.destinationByPlacement({
				sourceBracketIdx: 0,
				placement: 10,
				progression: validated,
			}),
		).toBe(1);
		expect(
			Progression.destinationByPlacement({
				sourceBracketIdx: 0,
				placement: 4,
				progression: validated,
			}),
		).toBe(null);
	});

	test("flags SAME_PLACEMENT_TO_MULTIPLE_BRACKETS when two rest sources share a bracket", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN_OF_8,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-4" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "5+" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "6+" }],
			},
		]) as Progression.ValidationError;
		expect(error.type).toBe("SAME_PLACEMENT_TO_MULTIPLE_BRACKETS");
	});

	test("flags SAME_PLACEMENT_TO_MULTIPLE_BRACKETS when rest overlaps an explicit placement", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN_OF_8,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-4,5+" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "7" }],
			},
		]) as Progression.ValidationError;
		expect(error.type).toBe("SAME_PLACEMENT_TO_MULTIPLE_BRACKETS");
		expect(sortedBracketIdxs(error)).toEqual([1, 2]);
	});

	test("flags SAME_PLACEMENT_TO_MULTIPLE_BRACKETS when a later bracket's rest starts below an earlier one's", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN_OF_8,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-4" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "6+" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "5+" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("SAME_PLACEMENT_TO_MULTIPLE_BRACKETS");
		expect(sortedBracketIdxs(error)).toEqual([2, 3]);
	});

	test("flags SAME_PLACEMENT_TO_MULTIPLE_BRACKETS when rest from the first placement overlaps another bracket", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN_OF_8,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1+" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "3" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("SAME_PLACEMENT_TO_MULTIPLE_BRACKETS");
		expect(sortedBracketIdxs(error)).toEqual([1, 2]);
	});

	test("accepts rest next to a bracket taking the same placement numbers from another bracket", () => {
		const result = getValidatedBrackets([
			ROUND_ROBIN_OF_8,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
			{
				settings: {},
				type: "round_robin",
				sources: [{ bracketId: "0", placements: "3+" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "2", placements: "1-4" }],
			},
		]);

		expect(Progression.isBrackets(result)).toBe(true);
	});

	test("still flags TOO_MANY_PLACEMENTS when rest's explicit max exceeds teamsPerGroup", () => {
		const error = getValidatedBrackets([
			{
				settings: { teamsPerGroup: 4 },
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-4" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "5+" }],
			},
		]) as Progression.ValidationError;
		expect(error.type).toBe("TOO_MANY_PLACEMENTS");
	});
});

describe("validatedSources - other rules", () => {
	test("accepts a single round robin with no follow-ups", () => {
		const result = getValidatedBrackets([ROUND_ROBIN]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("accepts a single A/B round robin with no follow-ups", () => {
		const result = getValidatedBrackets([
			{
				settings: {
					hasAbDivisions: true,
					teamsPerGroup: 6,
				},
				type: "round_robin",
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("accepts a swiss to round robin progression", () => {
		const result = getValidatedBrackets([
			SWISS,
			{
				settings: {},
				type: "round_robin",
				sources: [{ bracketId: "0", placements: "1,2" }],
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("accepts a round robin to round robin progression", () => {
		const result = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "round_robin",
				sources: [{ bracketId: "0", placements: "1,2" }],
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("allows ending with a format that has many winners (swiss with many groups)", () => {
		const result = getValidatedBrackets([
			{
				settings: {
					groupCount: 2,
				},
				type: "swiss",
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("handles SAME_PLACEMENT_TO_MULTIPLE_BRACKETS", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "2-3" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("SAME_PLACEMENT_TO_MULTIPLE_BRACKETS");
		expect((error as any).bracketIdxs).toEqual([1, 2]);
	});

	test("handles GAP_IN_PLACEMENTS", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "3" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("GAP_IN_PLACEMENTS");
		expect((error as any).bracketIdxs).toEqual([1, 2]);
	});

	test("only flags GAP_IN_PLACEMENTS brackets sourcing from the problematic bracket", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "3" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "1", placements: "1" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("GAP_IN_PLACEMENTS");
		// bracket 3 sources from bracket 1, not from the gap in bracket 0
		expect((error as any).bracketIdxs).toEqual([1, 2]);
	});

	test("handles TOO_MANY_PLACEMENTS", () => {
		const error = getValidatedBrackets([
			{
				settings: {
					teamsPerGroup: 4,
				},
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1,2,3,4,5" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("TOO_MANY_PLACEMENTS");
		expect((error as any).bracketIdx).toEqual(1);
	});

	test("accepts more placements than a round robin group holds from a Swiss bracket", () => {
		const result = getValidatedBracketsFromPlacements("1-8", SWISS);

		expect(Progression.isBrackets(result)).toBe(true);
	});

	test("handles PLACEMENT_TOO_HIGH", () => {
		const error = getValidatedBrackets([
			{
				settings: { teamsPerGroup: 200 },
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-101" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("PLACEMENT_TOO_HIGH");
		expect((error as any).bracketIdx).toEqual(1);
	});

	test("does not flag PLACEMENT_TOO_HIGH at the max boundary", () => {
		const result = getValidatedBrackets([
			{
				settings: { teamsPerGroup: 200 },
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-100" }],
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("does not flag TOO_MANY_PLACEMENTS when larger round robin has valid high placements", () => {
		const result = getValidatedBrackets([
			{
				settings: { teamsPerGroup: 6 },
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1,2,3,4,5,6" }],
			},
			{
				settings: { teamsPerGroup: 4 },
				type: "round_robin",
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("flags TOO_MANY_PLACEMENTS on A/B divisions when placement exceeds per-division size", () => {
		const error = getValidatedBrackets([
			{
				settings: {
					hasAbDivisions: true,
					teamsPerGroup: 6,
				},
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1,2,3,4" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("TOO_MANY_PLACEMENTS");
		expect((error as any).bracketIdx).toEqual(1);
	});

	test("accepts A/B divisions placements up to per-division size", () => {
		const result = getValidatedBrackets([
			{
				settings: {
					hasAbDivisions: true,
					teamsPerGroup: 6,
				},
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1,2,3" }],
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("handles DUPLICATE_BRACKET_NAME", () => {
		const error = getValidatedBrackets([
			{
				settings: {},
				type: "round_robin",
				name: "Bracket 1",
			},
			{
				settings: {},
				type: "single_elimination",
				name: "Bracket 1",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("DUPLICATE_BRACKET_NAME");
		expect((error as any).bracketIdxs).toEqual([0, 1]);
	});

	test("handles NAME_MISSING", () => {
		const error = getValidatedBrackets([
			{
				settings: {},
				type: "round_robin",
				name: "",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("NAME_MISSING");
		expect((error as any).bracketIdx).toEqual(0);
	});

	test("handles NEGATIVE_PROGRESSION", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "-1,-2" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("NEGATIVE_PROGRESSION");
		expect((error as any).bracketIdx).toEqual(1);
	});

	test("allows single elimination positive progression", () => {
		const result = getValidatedBrackets([
			SINGLE_ELIMINATION,
			{
				settings: {},
				type: "double_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]);

		expect(Progression.isBrackets(result)).toBe(true);
	});

	test("handles MIXED_POSITIVE_NEGATIVE_PLACEMENTS", () => {
		const error = getValidatedBrackets([
			SINGLE_ELIMINATION,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1,-1" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("MIXED_POSITIVE_NEGATIVE_PLACEMENTS");
		expect((error as any).bracketIdx).toEqual(1);
	});

	test("allows single elimination to source an underground bracket", () => {
		const result = getValidatedBrackets([
			SINGLE_ELIMINATION,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "-1" }],
			},
		]);

		expect(Progression.isBrackets(result)).toBe(true);
	});

	test("allows double elimination positive progression", () => {
		const result = getValidatedBrackets([
			DOUBLE_ELIMINATION,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]);

		expect(Progression.isBrackets(result)).toBe(true);
	});

	test("handles SWISS_EARLY_ADVANCE_NO_DESTINATION", () => {
		// Swiss bracket with early advance but no destination
		const error = getValidatedBrackets([
			{
				settings: {
					advanceThreshold: 3,
				},
				type: "swiss",
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("SWISS_EARLY_ADVANCE_NO_DESTINATION");
		expect((error as any).bracketIdx).toEqual(0);
	});

	test("allows Swiss early advance when bracket has destination", () => {
		const result = getValidatedBrackets([
			{
				settings: {
					advanceThreshold: 3,
				},
				type: "swiss",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-4" }],
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("accepts A/B divisions on a round robin starting bracket with even teamsPerGroup", () => {
		const result = getValidatedBrackets([
			{
				settings: {
					hasAbDivisions: true,
					teamsPerGroup: 6,
				},
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("handles AB_DIVISIONS_NOT_ROUND_ROBIN", () => {
		const error = getValidatedBrackets([
			{
				settings: {
					hasAbDivisions: true,
				},
				type: "swiss",
				name: "Swiss",
			},
			{
				settings: {},
				type: "single_elimination",
				name: "Finals",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("AB_DIVISIONS_NOT_ROUND_ROBIN");
		expect((error as any).bracketIdx).toEqual(0);
	});

	test("handles AB_DIVISIONS_NOT_STARTING", () => {
		const error = getValidatedBrackets([
			{
				settings: {},
				type: "round_robin",
				name: "Group stage",
			},
			{
				settings: {
					hasAbDivisions: true,
					teamsPerGroup: 4,
				},
				type: "round_robin",
				name: "Second RR",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
			{
				settings: {},
				type: "single_elimination",
				name: "Finals",
				sources: [{ bracketId: "1", placements: "1-2" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("AB_DIVISIONS_NOT_STARTING");
		expect((error as any).bracketIdx).toEqual(1);
	});

	test("handles AB_DIVISIONS_ODD_TEAMS_PER_GROUP", () => {
		const error = getValidatedBrackets([
			{
				settings: {
					hasAbDivisions: true,
					teamsPerGroup: 5,
				},
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("AB_DIVISIONS_ODD_TEAMS_PER_GROUP");
		expect((error as any).bracketIdx).toEqual(0);
	});

	test("accepts A/B divisions when teamsPerGroup is unset (default is even)", () => {
		const result = getValidatedBrackets([
			{
				settings: {
					hasAbDivisions: true,
				},
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test("does not apply A/B validation when hasAbDivisions is absent", () => {
		const result = getValidatedBrackets([
			{
				settings: {
					teamsPerGroup: 5,
				},
				type: "round_robin",
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test.each([
		{ groupCount: 0, why: "no groups" },
		{ groupCount: 17, why: "more groups than offered" },
	])("handles INVALID_GROUP_COUNT ($why)", ({ groupCount }) => {
		const error = getValidatedBrackets([
			{ settings: { groupCount }, type: "double_elimination" },
		]) as Progression.ValidationError;

		expect(error.type).toBe("INVALID_GROUP_COUNT");
	});

	test("accepts an elimination bracket split into groups", () => {
		const result = getValidatedBrackets([
			{ settings: { groupCount: 8 }, type: "double_elimination" },
		]);

		expect(Array.isArray(result)).toBe(true);
	});

	test.each([
		{ type: "round_robin", why: "round robin" },
		{ type: "swiss", why: "swiss" },
	] as const)("handles INVALID_SKIPPED_ROUNDS ($why)", ({ type }) => {
		const error = getValidatedBrackets([
			{ settings: { skippedRounds: [] }, type },
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
		]) as Progression.ValidationError;

		expect(error).toEqual({ type: "INVALID_SKIPPED_ROUNDS", bracketIdx: 0 });
	});

	test.each([
		{
			type: "single_elimination",
			skippedRounds: ["SEMIS"],
			why: "SE semis skipped while finals played",
		},
		{
			type: "single_elimination",
			skippedRounds: ["SEMIS", "FINALS"],
			why: "SE semis skipped while third place match played",
		},
		{
			type: "single_elimination",
			skippedRounds: ["GRAND_FINALS"],
			why: "DE round on SE",
		},
		{
			type: "double_elimination",
			skippedRounds: ["FINALS"],
			why: "SE round on DE",
		},
		{
			type: "double_elimination",
			skippedRounds: ["GRAND_FINALS"],
			why: "DE grand finals skipped while bracket reset played",
		},
		{
			type: "double_elimination",
			skippedRounds: ["WB_FINALS", "BRACKET_RESET"],
			why: "DE winners finals skipped while later rounds played",
		},
	] as const)(
		"handles INVALID_SKIPPED_ROUNDS ($why)",
		({ type, skippedRounds }) => {
			const error = getValidatedBrackets([
				ROUND_ROBIN,
				{
					settings: { skippedRounds: [...skippedRounds] },
					type,
					sources: [{ bracketId: "0", placements: "1-2" }],
				},
			]) as Progression.ValidationError;

			expect(error).toEqual({ type: "INVALID_SKIPPED_ROUNDS", bracketIdx: 1 });
		},
	);

	test.each([
		{ type: "single_elimination", skippedRounds: [], why: "SE none skipped" },
		{
			type: "single_elimination",
			skippedRounds: ["THIRD_PLACE_MATCH"],
			why: "SE third place match",
		},
		{
			type: "single_elimination",
			skippedRounds: ["SEMIS", "FINALS", "THIRD_PLACE_MATCH"],
			why: "SE semis with dependents",
		},
		{
			type: "double_elimination",
			skippedRounds: ["BRACKET_RESET"],
			why: "DE bracket reset",
		},
		{
			type: "double_elimination",
			skippedRounds: ["LB_FINALS", "GRAND_FINALS", "BRACKET_RESET"],
			why: "DE losers finals with dependents",
		},
	] as const)(
		"accepts valid skipped rounds ($why)",
		({ type, skippedRounds }) => {
			const result = getValidatedBrackets([
				{ settings: { skippedRounds: [...skippedRounds] }, type },
			]);

			expect(Array.isArray(result)).toBe(true);
		},
	);

	test("handles EMPTY_PLACEMENTS_ON_NON_SWISS (DE source with empty placements)", () => {
		const error = Progression.bracketsToValidationError([
			{
				name: "Bracket 1",
				type: "double_elimination",
				settings: {},
				requiresCheckIn: false,
			},
			{
				name: "Bracket 2",
				type: "double_elimination",
				settings: {},
				requiresCheckIn: false,
				sources: [{ bracketIdx: 0, placements: [] }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("EMPTY_PLACEMENTS_ON_NON_SWISS");
	});

	test("handles EMPTY_PLACEMENTS_ON_NON_SWISS (Swiss source without early advance)", () => {
		const error = Progression.bracketsToValidationError([
			{
				name: "Swiss",
				type: "swiss",
				settings: {},
				requiresCheckIn: false,
			},
			{
				name: "Finals",
				type: "double_elimination",
				settings: {},
				requiresCheckIn: false,
				sources: [{ bracketIdx: 0, placements: [] }],
			},
		]);

		expect(error).toEqual({
			type: "EMPTY_PLACEMENTS_ON_NON_SWISS",
			bracketIdx: 1,
		});
	});

	test("allows empty placements when source is Swiss with advanceThreshold", () => {
		const result = Progression.bracketsToValidationError([
			{
				name: "Swiss",
				type: "swiss",
				settings: { advanceThreshold: 3 },
				requiresCheckIn: false,
			},
			{
				name: "Finals",
				type: "double_elimination",
				settings: {},
				requiresCheckIn: false,
				sources: [{ bracketIdx: 0, placements: [] }],
			},
		]);

		expect(result).toBeNull();
	});
});

describe("Progression.isRoundRobinOnly", () => {
	test.each([
		{
			why: "a lone round robin",
			brackets: [roundRobin({})],
			expected: true,
		},
		{
			why: "a lone A/B divisions round robin",
			brackets: [roundRobin({ hasAbDivisions: true })],
			expected: false,
		},
		{
			why: "a round robin followed by another bracket",
			brackets: progressions.roundRobinToSingleElimination,
			expected: false,
		},
		{
			why: "a lone single elimination",
			brackets: progressions.singleElimination,
			expected: false,
		},
	])("$why: $expected", ({ brackets, expected }) => {
		expect(Progression.isRoundRobinOnly(brackets)).toBe(expected);
	});
});

describe("Progression.finalsBracketIdx", () => {
	test.each([
		{ why: "SE", progression: progressions.singleElimination, expected: 0 },
		{
			why: "RR->SE",
			progression: progressions.roundRobinToSingleElimination,
			expected: 1,
		},
		{ why: "low ink", progression: progressions.lowInk, expected: 3 },
		{
			why: "swiss (early advance)",
			progression: progressions.swissEarlyAdvance,
			expected: 1,
		},
		{
			why: "many starter brackets",
			progression: progressions.manyStartBrackets,
			expected: 2,
		},
		{
			why: "only the group winners advancing to the top bracket",
			progression: [
				parsedBracket("Groups", "round_robin"),
				parsedBracket("Top", "single_elimination", [
					{ bracketIdx: 0, placements: [1] },
				]),
				parsedBracket("Second chance", "single_elimination", [
					{ bracketIdx: 0, placements: [2, 3] },
				]),
			],
			expected: 1,
		},
	])("is $expected for $why", ({ progression, expected }) => {
		expect(Progression.finalsBracketIdx(progression)).toBe(expected);
	});

	test("follows the division of the given starting bracket", () => {
		expect(
			Progression.finalsBracketIdx(progressions.manyStartBrackets, 1),
		).toBe(3);
	});
});

describe("Progression.hasAbDivisionsFinals", () => {
	test.each([
		{
			why: "an A/B divisions round robin as the only bracket",
			progression: [
				parsedBracket("Groups", "round_robin", undefined, {
					hasAbDivisions: true,
				}),
			],
			expected: true,
		},
		{
			why: "a round robin without A/B divisions as the only bracket",
			progression: [parsedBracket("Groups", "round_robin")],
			expected: false,
		},
		{
			why: "an A/B divisions round robin followed by a top cut",
			progression: [
				parsedBracket("Groups", "round_robin", undefined, {
					hasAbDivisions: true,
				}),
				parsedBracket("Top cut", "single_elimination", [
					{ bracketIdx: 0, placements: [1, 2] },
				]),
			],
			expected: false,
		},
	])("is $expected for $why", ({ progression, expected }) => {
		expect(Progression.hasAbDivisionsFinals(progression)).toBe(expected);
	});
});

describe("isUnderground", () => {
	test("handles SE", () => {
		expect(Progression.isUnderground(0, progressions.singleElimination)).toBe(
			false,
		);
	});

	test("handles RR->SE", () => {
		expect(
			Progression.isUnderground(0, progressions.roundRobinToSingleElimination),
		).toBe(false);
		expect(
			Progression.isUnderground(1, progressions.roundRobinToSingleElimination),
		).toBe(false);
	});

	test("handles low ink", () => {
		expect(Progression.isUnderground(0, progressions.lowInk)).toBe(false);
		expect(Progression.isUnderground(1, progressions.lowInk)).toBe(true);
		expect(Progression.isUnderground(2, progressions.lowInk)).toBe(false);
		expect(Progression.isUnderground(3, progressions.lowInk)).toBe(false);
	});

	test("many starter brackets", () => {
		expect(Progression.isUnderground(0, progressions.manyStartBrackets)).toBe(
			false,
		);
		expect(Progression.isUnderground(1, progressions.manyStartBrackets)).toBe(
			false,
		);
		expect(Progression.isUnderground(2, progressions.manyStartBrackets)).toBe(
			false,
		);
		expect(Progression.isUnderground(3, progressions.manyStartBrackets)).toBe(
			false,
		);
	});

	test("handles SE w/ underground bracket", () => {
		expect(
			Progression.isUnderground(
				0,
				progressions.singleEliminationWithUnderground,
			),
		).toBe(false);
		expect(
			Progression.isUnderground(
				1,
				progressions.singleEliminationWithUnderground,
			),
		).toBe(true);
	});

	test("redemption bracket feeding the finals is not underground", () => {
		expect(Progression.isUnderground(0, progressions.multiSourceTopCut)).toBe(
			false,
		);
		expect(Progression.isUnderground(1, progressions.multiSourceTopCut)).toBe(
			false,
		);
		expect(Progression.isUnderground(2, progressions.multiSourceTopCut)).toBe(
			false,
		);
	});

	test("a redemption bracket sending only its winner to the finals is not underground", () => {
		expect(Progression.isUnderground(2, REDEMPTION_FOR_ELIMINATED)).toBe(false);
	});

	test("a redemption bracket reaching the finals through another redemption bracket is not underground", () => {
		const progression = [
			parsedBracket("Pools", "round_robin", undefined, { teamsPerGroup: 8 }),
			parsedBracket("Redemption 1", "single_elimination", [
				{ bracketIdx: 0, placements: [3, 4, 5, 6] },
			]),
			parsedBracket("Redemption 2", "single_elimination", [
				{ bracketIdx: 1, placements: [1, 2] },
			]),
			parsedBracket("Finals", "single_elimination", [
				{ bracketIdx: 0, placements: [1, 2] },
				{ bracketIdx: 2, placements: [1] },
			]),
		];

		expect(Progression.isUnderground(1, progression)).toBe(false);
		expect(Progression.isUnderground(2, progression)).toBe(false);
	});

	test("a bracket for eliminated teams whose winners only reach another side bracket is underground", () => {
		const progression = [
			parsedBracket("Main", "single_elimination"),
			parsedBracket("Underground", "single_elimination", [
				{ bracketIdx: 0, placements: [-1] },
			]),
			parsedBracket("Underground finals", "single_elimination", [
				{ bracketIdx: 1, placements: [1] },
			]),
		];

		expect(Progression.isUnderground(1, progression)).toBe(true);
		expect(Progression.isUnderground(2, progression)).toBe(true);
	});

	test("throws if given idx is out of bounds", () => {
		expect(() =>
			Progression.isUnderground(1, progressions.singleElimination),
		).toThrow();
	});
});

describe("Progression.undergroundBracketIdxs", () => {
	test("lists only the brackets taking its eliminated teams", () => {
		expect(
			Progression.undergroundBracketIdxs(1, REDEMPTION_FOR_ELIMINATED),
		).toEqual([2]);
	});
});

describe("Progression.bracketsReachableFrom", () => {
	test("lists a bracket reachable by several routes once", () => {
		expect(
			Progression.bracketsReachableFrom(0, progressions.multiSourceTopCut),
		).toEqual([0, 1, 2]);
	});
});

describe("Progression.placementsToString", () => {
	test.each([
		{ why: "consecutive placements", placements: [1, 2, 3], expected: "1-3" },
		{
			why: "placements with gaps",
			placements: [1, 3, 4, 6, 7],
			expected: "1,3-4,6-7",
		},
		{ why: "placements out of order", placements: [3, 1, 2], expected: "1-3" },
		{
			why: "eliminated teams",
			placements: [-2, -1],
			expected: "-1,-2",
		},
		{
			why: "eliminated teams out of order",
			placements: [-1, -3, -2],
			expected: "-1,-2,-3",
		},
		{
			why: "rest after a single placement",
			placements: [5, 6],
			rest: true,
			expected: "5,6+",
		},
		{ why: "no placements", placements: [], expected: "" },
	])("$why", ({ placements, rest, expected }) => {
		expect(Progression.placementsToString(placements, rest)).toBe(expected);
	});
});

describe("changedBracketProgression", () => {
	test("reports changed bracket indexes", () => {
		const withChanges = structuredClone(progressions.lowInk);
		withChanges[0].name = "New name";
		withChanges[1].type = "swiss";

		expect(
			Progression.changedBracketProgression(progressions.lowInk, withChanges),
		).toEqual([0, 1]);
	});

	test("returns an empty array if nothing changed", () => {
		expect(
			Progression.changedBracketProgression(
				progressions.lowInk,
				progressions.lowInk,
			),
		).toEqual([]);
	});
});

const division = (
	name: string,
	overrides: Partial<Progression.ParsedBracket> = {},
): Progression.ParsedBracket => ({
	name,
	type: "single_elimination",
	requiresCheckIn: false,
	settings: {},
	...overrides,
});

const D1 = division("Division 1");
const D2 = division("Division 2");
const D3 = division("Division 3");

describe("changedFormatBracketIdxs", () => {
	test.each([
		{ why: "identical", newProgression: [D1, D2], expected: [] },
		{ why: "bracket appended", newProgression: [D1, D2, D3], expected: [] },
		{
			why: "only requiresCheckIn changed",
			newProgression: [D1, { ...D2, requiresCheckIn: true }],
			expected: [],
		},
		{
			why: "settings changed",
			newProgression: [
				D1,
				{ ...D2, settings: { skippedRounds: ["THIRD_PLACE_MATCH"] } },
			],
			expected: [1],
		},
		{
			why: "only tiebreaker order changed",
			newProgression: [
				D1,
				{
					...D2,
					settings: {
						tiebreakers: ["MAP_RECORD", "WINS_AGAINST_TIED"],
					},
				},
			],
			expected: [],
		},
		{
			why: "type changed",
			newProgression: [{ ...D1, type: "double_elimination" }, D2],
			expected: [0],
		},
		{
			why: "name changed",
			newProgression: [D1, { ...D2, name: "Division Two" }],
			expected: [1],
		},
		{ why: "trailing bracket removed", newProgression: [D1], expected: [1] },
	] satisfies Array<{
		why: string;
		newProgression: Progression.ParsedBracket[];
		expected: number[];
	}>)("$why", ({ newProgression, expected }) => {
		expect(
			Progression.changedFormatBracketIdxs([D1, D2], newProgression),
		).toEqual(expected);
	});
});

describe("Progression.changedBracketProgressionFormat", () => {
	test.each([
		{ why: "nothing changed", newProgression: [D1, D2], expected: false },
		{
			why: "only check-in changed",
			newProgression: [D1, { ...D2, requiresCheckIn: true }],
			expected: false,
		},
		{
			why: "one bracket's type changed",
			newProgression: [D1, { ...D2, type: "double_elimination" as const }],
			expected: true,
		},
	])("is $expected when $why", ({ newProgression, expected }) => {
		expect(
			Progression.changedBracketProgressionFormat([D1, D2], newProgression),
		).toBe(expected);
	});
});

describe("bracketIdxsForStandings", () => {
	test("handles SE", () => {
		expect(
			Progression.bracketIdxsForStandings(progressions.singleElimination),
		).toEqual([0]);
	});

	test("handles RR->SE", () => {
		expect(
			Progression.bracketIdxsForStandings(
				progressions.roundRobinToSingleElimination,
			),
		).toEqual([1, 0]);
	});

	test("handles low ink", () => {
		expect(Progression.bracketIdxsForStandings(progressions.lowInk)).toEqual([
			3, 2, 1,
			0,
			// NOTE: 2 is included so that teams eliminated in it are not dropped down to the starting bracket
		]);
	});

	test("handles many starter brackets", () => {
		expect(
			Progression.bracketIdxsForStandings(progressions.manyStartBrackets),
		).toEqual([2, 0]); // NOTE, 3,1 excluded because they are not in the main progression
	});

	test("handles many starter brackets from a non-first starting bracket", () => {
		expect(
			Progression.bracketIdxsForStandings(progressions.manyStartBrackets, 1),
		).toEqual([3, 1]);
	});

	test("handles swiss (one group)", () => {
		expect(
			Progression.bracketIdxsForStandings(progressions.swissOneGroup),
		).toEqual([0]);
	});

	test("handles DE w/ underground bracket", () => {
		expect(
			Progression.bracketIdxsForStandings(
				progressions.doubleEliminationWithUnderground,
			),
		).toEqual([0]); // missing 1 because it's underground when DE is the source
	});

	test("handles SE w/ underground bracket", () => {
		expect(
			Progression.bracketIdxsForStandings(
				progressions.singleEliminationWithUnderground,
			),
		).toEqual([0]); // missing 1 because it's underground when SE is the source
	});

	test("does not treat a bracket as intermediate just because an underground bracket sources from it", () => {
		expect(
			Progression.bracketIdxsForStandings(
				progressions.swissToTwoSingleEliminationsWithUnderground,
			),
		).toEqual([1, 2, 0]); // missing 3 because it's underground
	});

	test("omits the finals of an underground bracket unless starting from the underground bracket", () => {
		const progression = [
			parsedBracket("Main", "single_elimination"),
			parsedBracket("Underground", "round_robin", [
				{ bracketIdx: 0, placements: [-1] },
			]),
			parsedBracket("Underground finals", "single_elimination", [
				{ bracketIdx: 1, placements: [1, 2] },
			]),
		];

		expect(Progression.bracketIdxsForStandings(progression)).toEqual([0]);
		expect(Progression.bracketIdxsForStandings(progression, 1)).toEqual([2, 1]);
	});

	test("keeps a bracket that gets teams from an underground bracket and from another one", () => {
		const progression = [
			parsedBracket("Main", "single_elimination"),
			parsedBracket("Underground", "single_elimination", [
				{ bracketIdx: 0, placements: [-1] },
			]),
			parsedBracket("Finals", "single_elimination", [
				{ bracketIdx: 0, placements: [1] },
				{ bracketIdx: 1, placements: [1] },
			]),
		];

		expect(Progression.bracketIdxsForStandings(progression)).toEqual([2, 0]);
	});

	test("keeps a finals bracket sourced positively from a SE redemption bracket", () => {
		expect(
			Progression.bracketIdxsForStandings(progressions.multiSourceTopCut),
		).toEqual([2, 1, 0]);
	});

	test("places a redemption bracket above the brackets taking lower placements from the same source", () => {
		expect(
			Progression.bracketIdxsForStandings(
				progressions.multiSourceTopCutWithConsolation,
			),
		).toEqual([2, 1, 3, 0]);
	});

	test("orders brackets by the placement of their teams in the shared ancestor bracket", () => {
		expect(
			Progression.bracketIdxsForStandings(
				progressions.poolsToBracketsViaIntermediateBrackets,
			),
		).toEqual([
			2, // Alpha (pools 1)
			3, // Beta (pools 2-4, via Redemption)
			1, // Redemption (pools 2-4)
			4, // Gamma (pools 5-6)
			5, // Delta (pools 7-8)
			7, // Epsilon (pools 9-11, via Epsilon Seeding)
			6, // Epsilon Seeding (pools 9-11)
			0, // Day 1 Pools
		]);
	});

	test("ranks a bracket by the best route its teams took when they come by several", () => {
		const progression = [
			parsedBracket("Pools", "round_robin", undefined, { teamsPerGroup: 8 }),
			parsedBracket("Redemption", "single_elimination", [
				{ bracketIdx: 0, placements: [5, 6, 7, 8] },
			]),
			parsedBracket("Mid", "single_elimination", [
				{ bracketIdx: 0, placements: [3, 4] },
			]),
			parsedBracket("Top", "single_elimination", [
				{ bracketIdx: 0, placements: [1, 2] },
				{ bracketIdx: 1, placements: [1] },
			]),
		];

		expect(Progression.bracketIdxsForStandings(progression)).toEqual([
			3, 2, 1, 0,
		]);
	});

	test("lists every bracket of a cyclic progression instead of hanging", () => {
		const progression = [
			parsedBracket("Pools", "round_robin"),
			parsedBracket("A", "single_elimination", [
				{ bracketIdx: 0, placements: [1, 2] },
				{ bracketIdx: 2, placements: [1] },
			]),
			parsedBracket("B", "single_elimination", [
				{ bracketIdx: 1, placements: [1] },
			]),
		];

		expect(
			Progression.bracketIdxsForStandings(progression).toSorted(
				(a, b) => a - b,
			),
		).toEqual([0, 1, 2]);
	});
});

describe("startingBrackets", () => {
	test("handles SE", () => {
		expect(
			Progression.startingBrackets(progressions.singleElimination),
		).toEqual([0]);
	});

	test("handles many starter brackets", () => {
		expect(
			Progression.startingBrackets(progressions.manyStartBrackets),
		).toEqual([0, 1]);
	});

	test("handles swiss (one group)", () => {
		expect(Progression.startingBrackets(progressions.swissOneGroup)).toEqual([
			0,
		]);
	});
});

describe("Progression.bracketIdxsInOrder", () => {
	test.each([
		{ why: "no order", bracketOrder: undefined, expected: [0, 1, 2] },
		{ why: "full order", bracketOrder: [2, 0, 1], expected: [2, 0, 1] },
		{
			why: "brackets added after the order was saved",
			bracketOrder: [1, 0],
			expected: [1, 0, 2],
		},
		{
			why: "idxs the progression no longer has",
			bracketOrder: [3, 2, -1, 0],
			expected: [2, 0, 1],
		},
		{ why: "duplicate idxs", bracketOrder: [1, 1, 0], expected: [1, 0, 2] },
	])("handles $why", ({ bracketOrder, expected }) => {
		expect(Progression.bracketIdxsInOrder(bracketOrder, 3)).toEqual(expected);
	});
});

describe("Progression.isBracketOrder", () => {
	const progression = progressions.lowInk.slice(0, 3);

	test.each([
		{ why: "every idx once", bracketOrder: [2, 0, 1], expected: true },
		{ why: "a missing idx", bracketOrder: [2, 0], expected: false },
		{ why: "a duplicate idx", bracketOrder: [2, 0, 0], expected: false },
		{ why: "an unknown idx", bracketOrder: [3, 0, 1], expected: false },
	])("$why -> $expected", ({ bracketOrder, expected }) => {
		expect(Progression.isBracketOrder(bracketOrder, progression)).toBe(
			expected,
		);
	});
});

describe("Progression.bracketOrderAfterProgressionChange", () => {
	const bracket = (name: string) => ({
		...progressions.singleElimination[0],
		name,
	});
	const ABC = [bracket("A"), bracket("B"), bracket("C")];

	test.each([
		{
			why: "no order",
			bracketOrder: undefined,
			newProgression: ABC,
			expected: undefined,
		},
		{
			why: "nothing removed",
			bracketOrder: [2, 0, 1],
			newProgression: ABC,
			expected: [2, 0, 1],
		},
		{
			why: "a bracket added",
			bracketOrder: [2, 0, 1],
			newProgression: [...ABC, bracket("D")],
			expected: [2, 0, 1],
		},
		{
			why: "a bracket removed",
			bracketOrder: [2, 0, 1],
			newProgression: [bracket("A"), bracket("C")],
			expected: [1, 0],
		},
		{
			why: "a bracket removed and another added in one edit",
			bracketOrder: [2, 0, 1],
			newProgression: [bracket("A"), bracket("C"), bracket("D")],
			expected: [1, 0],
		},
		{
			why: "a bracket renamed",
			bracketOrder: [2, 0, 1],
			newProgression: [bracket("A"), bracket("B"), bracket("C2")],
			expected: [0, 1],
		},
	])(
		"follows the brackets by name ($why)",
		({ bracketOrder, newProgression, expected }) => {
			expect(
				Progression.bracketOrderAfterProgressionChange({
					bracketOrder,
					oldProgression: ABC,
					newProgression,
				}),
			).toEqual(expected);
		},
	);

	test("an order saved before a bracket was added survives removing another later", () => {
		const withD = [...ABC, bracket("D")];
		const afterAdd = Progression.bracketOrderAfterProgressionChange({
			bracketOrder: [2, 0, 1],
			oldProgression: ABC,
			newProgression: withD,
		});
		const withoutB = [bracket("A"), bracket("C"), bracket("D")];
		const afterRemove = Progression.bracketOrderAfterProgressionChange({
			bracketOrder: afterAdd,
			oldProgression: withD,
			newProgression: withoutB,
		});

		expect(
			Progression.bracketIdxsInOrder(afterRemove, withoutB.length).map(
				(idx) => withoutB[idx].name,
			),
		).toEqual(["C", "A", "D"]);
	});
});

describe("destinationsFromBracketIdx", () => {
	test("returns correct destination (one destination)", () => {
		expect(
			Progression.destinationsFromBracketIdx(
				0,
				progressions.roundRobinToSingleElimination,
			),
		).toEqual([1]);
	});

	test("returns correct destination (many destinations)", () => {
		expect(
			Progression.destinationsFromBracketIdx(0, progressions.lowInk),
		).toEqual([1, 2]);
	});

	test("returns an empty array if no destinations", () => {
		expect(
			Progression.destinationsFromBracketIdx(0, progressions.singleElimination),
		).toEqual([]);
	});
});

describe("destinationByPlacement", () => {
	test("returns correct destination for a given placement", () => {
		const result = Progression.destinationByPlacement({
			sourceBracketIdx: 0,
			placement: 1,
			progression: progressions.roundRobinToSingleElimination,
		});
		expect(result).toBe(1);
	});

	test("returns null if no destination for the given placement", () => {
		const result = Progression.destinationByPlacement({
			sourceBracketIdx: 0,
			placement: 5,
			progression: progressions.roundRobinToSingleElimination,
		});
		expect(result).toBeNull();
	});

	test("returns correct destination for negative placements", () => {
		const result = Progression.destinationByPlacement({
			sourceBracketIdx: 0,
			placement: -1,
			progression: progressions.doubleEliminationWithUnderground,
		});
		expect(result).toBe(1);
	});

	test("returns correct destination for many start brackets", () => {
		const result = Progression.destinationByPlacement({
			sourceBracketIdx: 1,
			placement: 1,
			progression: progressions.manyStartBrackets,
		});
		expect(result).toBe(3);
	});
});

describe("validatedBracketsToInputFormat", () => {
	test("converts empty placements back to empty string", () => {
		const parsedBrackets: Progression.ParsedBracket[] = [
			{
				type: "swiss",
				settings: { advanceThreshold: 3 },
				name: "Swiss Bracket",
				requiresCheckIn: false,
			},
			{
				type: "single_elimination",
				settings: {},
				name: "Final Bracket",
				requiresCheckIn: false,
				sources: [
					{
						bracketIdx: 0,
						placements: [],
					},
				],
			},
		];

		const result = Progression.validatedBracketsToInputFormat(parsedBrackets);

		expect(result[1].sources).toEqual([
			{
				bracketId: "0",
				placements: "",
			},
		]);
	});
});

describe("bracketDepth", () => {
	test("returns 0 for starting bracket with no sources", () => {
		expect(Progression.bracketDepth(0, progressions.singleElimination)).toBe(0);
	});

	test("returns 0 for starting bracket and 1 for bracket sourced from it", () => {
		expect(
			Progression.bracketDepth(0, progressions.roundRobinToSingleElimination),
		).toBe(0);
		expect(
			Progression.bracketDepth(1, progressions.roundRobinToSingleElimination),
		).toBe(1);
	});

	test("handles complex progression with multiple depth levels", () => {
		expect(Progression.bracketDepth(0, progressions.lowInk)).toBe(0);
		expect(Progression.bracketDepth(1, progressions.lowInk)).toBe(1);
		expect(Progression.bracketDepth(2, progressions.lowInk)).toBe(1);
		expect(Progression.bracketDepth(3, progressions.lowInk)).toBe(2);
	});

	test("handles multiple starting brackets", () => {
		expect(Progression.bracketDepth(0, progressions.manyStartBrackets)).toBe(0);
		expect(Progression.bracketDepth(1, progressions.manyStartBrackets)).toBe(0);
		expect(Progression.bracketDepth(2, progressions.manyStartBrackets)).toBe(1);
		expect(Progression.bracketDepth(3, progressions.manyStartBrackets)).toBe(1);
	});

	test("handles underground brackets", () => {
		expect(
			Progression.bracketDepth(
				0,
				progressions.doubleEliminationWithUnderground,
			),
		).toBe(0);
		expect(
			Progression.bracketDepth(
				1,
				progressions.doubleEliminationWithUnderground,
			),
		).toBe(1);
	});

	test("throws if given idx is out of bounds", () => {
		expect(() =>
			Progression.bracketDepth(1, progressions.singleElimination),
		).toThrow();
	});
});

describe("validatedSources - DUPLICATE_SOURCE_BRACKET", () => {
	test("flags a destination sourcing the same bracket twice", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [
					{ bracketId: "0", placements: "1-2" },
					{ bracketId: "0", placements: "3-4" },
				],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("DUPLICATE_SOURCE_BRACKET");
		expect((error as any).bracketIdx).toBe(1);
	});

	test("accepts different destinations sourcing the same bracket", () => {
		expect(
			Progression.bracketsToValidationError(progressions.lowInk),
		).toBeNull();
	});
});

describe("validatedSources - CYCLIC_PROGRESSION", () => {
	test("flags two brackets sourcing each other", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [
					{ bracketId: "0", placements: "1-2" },
					{ bracketId: "2", placements: "1" },
				],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "1", placements: "1" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("CYCLIC_PROGRESSION");
		expect((error as any).bracketIdxs).toEqual([1, 2]);
	});

	test("flags a bracket sourcing itself", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "1", placements: "1" }],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("CYCLIC_PROGRESSION");
		expect((error as any).bracketIdxs).toEqual([1]);
	});

	test("flags every bracket of a three bracket loop", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [
					{ bracketId: "0", placements: "1-2" },
					{ bracketId: "3", placements: "1" },
				],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "1", placements: "1" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "2", placements: "1" }],
			},
		]);

		expect(error).toEqual({
			type: "CYCLIC_PROGRESSION",
			bracketIdxs: [1, 2, 3],
		});
	});

	test("accepts a bracket sourcing one that comes later in the list", () => {
		const result = getValidatedBrackets([
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "1", placements: "1-4" }],
			},
			ROUND_ROBIN,
		]);

		expect(Progression.isBrackets(result)).toBe(true);
	});

	test("accepts brackets sharing a source (diamond shaped progression)", () => {
		expect(
			Progression.bracketsToValidationError(progressions.lowInk),
		).toBeNull();
	});
});

describe("validatedSources - MERGED_STARTING_BRACKETS", () => {
	test("flags a bracket sourcing two starting brackets", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [
					{ bracketId: "0", placements: "1-2" },
					{ bracketId: "1", placements: "1-2" },
				],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("MERGED_STARTING_BRACKETS");
		expect((error as any).bracketIdx).toBe(2);
	});

	test("flags a merge that happens through intermediate brackets", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "0", placements: "1-2" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "1", placements: "1-2" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [
					{ bracketId: "2", placements: "1" },
					{ bracketId: "3", placements: "1" },
				],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("MERGED_STARTING_BRACKETS");
		expect((error as any).bracketIdx).toBe(4);
	});

	test("reports the bracket where the merge happens, not the ones after it", () => {
		const error = getValidatedBrackets([
			ROUND_ROBIN,
			ROUND_ROBIN,
			{
				settings: {},
				type: "single_elimination",
				sources: [{ bracketId: "3", placements: "1-2" }],
			},
			{
				settings: {},
				type: "single_elimination",
				sources: [
					{ bracketId: "0", placements: "1-2" },
					{ bracketId: "1", placements: "1-2" },
				],
			},
		]) as Progression.ValidationError;

		expect(error.type).toBe("MERGED_STARTING_BRACKETS");
		expect((error as any).bracketIdx).toBe(3);
	});

	test("accepts many starting brackets that never merge", () => {
		expect(
			Progression.bracketsToValidationError(progressions.manyStartBrackets),
		).toBeNull();
	});

	test("accepts many sources that all come from the same starting bracket", () => {
		expect(
			Progression.bracketsToValidationError(progressions.multiSourceTopCut),
		).toBeNull();
	});
});

describe("sortedSourcesForSeeding", () => {
	test("orders a direct source above one that took a redemption route", () => {
		const topCut: Progression.ParsedBracket = progressions.multiSourceTopCut[2];

		const sorted = Progression.sortedSourcesForSeeding(
			topCut.sources!,
			progressions.multiSourceTopCut,
		);

		expect(sorted.map((source) => source.bracketIdx)).toEqual([0, 1]);
	});

	test("orders a bracket's advancing teams above those that came through the redemption bracket for its eliminated teams", () => {
		const finals = REDEMPTION_FOR_ELIMINATED[3];

		const sorted = Progression.sortedSourcesForSeeding(
			finals.sources!,
			REDEMPTION_FOR_ELIMINATED,
		);

		expect(sorted.map((source) => source.bracketIdx)).toEqual([1, 2]);
	});

	test("keeps the original order when sources share no ancestor bracket", () => {
		const progression: Progression.ParsedBracket[] = [
			{
				name: "Group A",
				type: "round_robin",
				settings: {},
				requiresCheckIn: false,
			},
			{
				name: "Group B",
				type: "round_robin",
				settings: {},
				requiresCheckIn: false,
			},
			{
				name: "Finals",
				type: "single_elimination",
				settings: {},
				requiresCheckIn: false,
				sources: [
					{ bracketIdx: 1, placements: [1, 2] },
					{ bracketIdx: 0, placements: [1, 2] },
				],
			},
		];

		const sorted = Progression.sortedSourcesForSeeding(
			progression[2].sources!,
			progression,
		);

		expect(sorted.map((source) => source.bracketIdx)).toEqual([1, 0]);
	});

	test("compares at the deepest common ancestor", () => {
		const progression: Progression.ParsedBracket[] = [
			{
				name: "Pools",
				type: "round_robin",
				settings: {},
				requiresCheckIn: false,
			},
			{
				name: "Redemption 1",
				type: "round_robin",
				settings: {},
				requiresCheckIn: false,
				sources: [{ bracketIdx: 0, placements: [5, 6, 7, 8] }],
			},
			{
				name: "Redemption 2",
				type: "round_robin",
				settings: {},
				requiresCheckIn: false,
				sources: [{ bracketIdx: 1, placements: [3, 4] }],
			},
			{
				name: "Finals",
				type: "single_elimination",
				settings: {},
				requiresCheckIn: false,
				sources: [
					{ bracketIdx: 2, placements: [1, 2] },
					{ bracketIdx: 1, placements: [1, 2] },
				],
			},
		];

		const sorted = Progression.sortedSourcesForSeeding(
			progression[3].sources!,
			progression,
		);

		expect(sorted.map((source) => source.bracketIdx)).toEqual([1, 2]);
	});

	test("orders teams eliminated from a follow-up bracket above lower direct placements", () => {
		const progression: Progression.ParsedBracket[] = [
			{
				name: "Pools",
				type: "round_robin",
				settings: {},
				requiresCheckIn: false,
			},
			{
				name: "Top Cut",
				type: "single_elimination",
				settings: {},
				requiresCheckIn: false,
				sources: [{ bracketIdx: 0, placements: [1, 2, 3, 4, 5, 6, 7, 8] }],
			},
			{
				name: "Consolation",
				type: "single_elimination",
				settings: {},
				requiresCheckIn: false,
				sources: [
					{ bracketIdx: 0, placements: [9, 10] },
					{ bracketIdx: 1, placements: [-1] },
				],
			},
		];

		const sorted = Progression.sortedSourcesForSeeding(
			progression[2].sources!,
			progression,
		);

		expect(sorted.map((source) => source.bracketIdx)).toEqual([1, 0]);
	});
});

function roundRobin(
	settings: Progression.ParsedBracket["settings"],
): Progression.ParsedBracket {
	return {
		name: "Groups",
		type: "round_robin",
		settings,
		requiresCheckIn: false,
	};
}
