import { describe, expect, test } from "vitest";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import { databaseTimestampToInstant } from "~/utils/dates";
import type { ValidationCtx } from "~/utils/schema";
import {
	defaultBracketsFormValues,
	formValuesToInputBrackets,
	progressionToFormValues,
	shiftBracketStartTimes,
	validateBracketProgressionFormValues,
} from "./calendar-progression-form";

const DOUBLE_ELIMINATION: Progression.ParsedBracket[] = [
	{
		name: "Main Bracket",
		type: "double_elimination",
		settings: {},
		requiresCheckIn: false,
	},
];

const RR_TO_SE_WITH_UNDERGROUND: Progression.ParsedBracket[] = [
	{
		name: "Groups stage",
		type: "round_robin",
		settings: { teamsPerGroup: 4 },
		requiresCheckIn: false,
	},
	{
		name: "Top cut",
		type: "single_elimination",
		settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
		requiresCheckIn: false,
		sources: [{ bracketIdx: 0, placements: [1, 2] }],
	},
	{
		name: "Underground bracket",
		type: "single_elimination",
		settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
		requiresCheckIn: true,
		sources: [{ bracketIdx: 0, placements: [3, 4] }],
	},
];

const CUSTOM_TIEBREAKER_ORDERS: Progression.ParsedBracket[] = [
	{
		name: "Groups",
		type: "round_robin",
		settings: {
			teamsPerGroup: 4,
			tiebreakers: ["MAP_RECORD", "WINS_AGAINST_TIED", "KNOCKOUTS"],
		},
		requiresCheckIn: false,
	},
	{
		name: "Swiss",
		type: "swiss",
		settings: {
			groupCount: 1,
			roundCount: 4,
			tiebreakers: [
				"OPPONENT_SET_WIN_PERCENTAGE",
				"LOSSES_AGAINST_TIED",
				"MAP_RECORD",
				"OPPONENT_MAP_WIN_PERCENTAGE",
			],
		},
		requiresCheckIn: false,
	},
];

const SWISS_EARLY_ADVANCE_TO_TOP_CUT: Progression.ParsedBracket[] = [
	{
		name: "Swiss",
		type: "swiss",
		settings: { groupCount: 1, roundCount: 5, advanceThreshold: 3 },
		requiresCheckIn: false,
	},
	{
		name: "Top cut",
		type: "single_elimination",
		settings: {},
		requiresCheckIn: false,
		sources: [{ bracketIdx: 0, placements: [] }],
	},
];

function roundTrip(progression: Progression.ParsedBracket[]) {
	const formValues = progressionToFormValues(progression);
	return Progression.validatedBrackets(
		formValuesToInputBrackets(formValues.brackets, formValues.progression),
	);
}

function validationIssues(formValues: {
	brackets: Parameters<typeof validateBracketProgressionFormValues>[0];
	progression: Parameters<typeof validateBracketProgressionFormValues>[1];
}) {
	const issues: Parameters<ValidationCtx["addIssue"]>[0][] = [];
	const ctx: ValidationCtx = {
		addIssue: (issue) => issues.push(issue),
	};

	validateBracketProgressionFormValues(
		formValues.brackets,
		formValues.progression,
		ctx,
	);

	return issues;
}

describe("progressionToFormValues + formValuesToInputBrackets", () => {
	test("round-trips a single double elimination bracket", () => {
		expect(roundTrip(DOUBLE_ELIMINATION)).toEqual(DOUBLE_ELIMINATION);
	});

	test("round-trips round robin to single elimination with an underground bracket", () => {
		expect(roundTrip(RR_TO_SE_WITH_UNDERGROUND)).toEqual(
			RR_TO_SE_WITH_UNDERGROUND,
		);
	});

	test("round-trips swiss with early advance (empty placements)", () => {
		expect(roundTrip(SWISS_EARLY_ADVANCE_TO_TOP_CUT)).toEqual(
			SWISS_EARLY_ADVANCE_TO_TOP_CUT,
		);
	});

	test("round-trips custom round robin and Swiss tiebreaker orders", () => {
		expect(roundTrip(CUSTOM_TIEBREAKER_ORDERS)).toEqual(
			CUSTOM_TIEBREAKER_ORDERS,
		);
	});

	test("loads stages without a saved order in default-order mode", () => {
		const progression: Progression.ParsedBracket[] = [
			{
				name: "Groups",
				type: "round_robin",
				settings: { teamsPerGroup: 4 },
				requiresCheckIn: false,
			},
		];
		const formValues = progressionToFormValues(progression);

		expect(formValues.brackets[0]?.tiebreakers).toEqual([]);
		expect(
			Progression.validatedBrackets(
				formValuesToInputBrackets(formValues.brackets, formValues.progression),
			),
		).toEqual(progression);
	});

	test("preserves a customized order even when it matches the default sequence", () => {
		const progression: Progression.ParsedBracket[] = [
			{
				name: "Groups",
				type: "round_robin",
				settings: {
					teamsPerGroup: 4,
					tiebreakers: ["WINS_AGAINST_TIED", "MAP_RECORD", "KNOCKOUTS"],
				},
				requiresCheckIn: false,
			},
		];
		const formValues = progressionToFormValues(progression);

		expect(formValues.brackets[0]?.tiebreakers).toEqual(
			progression[0]?.settings.tiebreakers,
		);
		expect(roundTrip(progression)).toEqual(progression);
	});

	test("removes set record from a previously saved custom order", () => {
		const progression: Progression.ParsedBracket[] = [
			{
				name: "Groups",
				type: "round_robin",
				settings: {
					teamsPerGroup: 4,
					tiebreakers: [
						"MAP_RECORD",
						"SET_RECORD",
						"WINS_AGAINST_TIED",
						"KNOCKOUTS",
					],
				},
				requiresCheckIn: false,
			},
		];

		expect(
			progressionToFormValues(progression).brackets[0]?.tiebreakers,
		).toEqual(["MAP_RECORD", "WINS_AGAINST_TIED", "KNOCKOUTS"]);
		expect(roundTrip(progression)).toEqual([
			{
				...progression[0],
				settings: {
					teamsPerGroup: 4,
					tiebreakers: ["MAP_RECORD", "WINS_AGAINST_TIED", "KNOCKOUTS"],
				},
			},
		]);
	});

	test("round-trips the N+ rest placements syntax", () => {
		const progression: Progression.ParsedBracket[] = [
			RR_TO_SE_WITH_UNDERGROUND[0],
			RR_TO_SE_WITH_UNDERGROUND[1],
			{
				...RR_TO_SE_WITH_UNDERGROUND[2],
				sources: [{ bracketIdx: 0, placements: [3, 4], rest: true }],
			},
		];

		expect(roundTrip(progression)).toEqual(progression);
	});

	test("round-trips a bracket sourcing teams from two brackets", () => {
		const progression: Progression.ParsedBracket[] = [
			RR_TO_SE_WITH_UNDERGROUND[0],
			RR_TO_SE_WITH_UNDERGROUND[2],
			{
				...RR_TO_SE_WITH_UNDERGROUND[1],
				sources: [
					{ bracketIdx: 0, placements: [1, 2] },
					{ bracketIdx: 1, placements: [1] },
				],
			},
		];

		expect(roundTrip(progression)).toEqual(progression);
	});

	test("round-trips bracket start time", () => {
		const progression: Progression.ParsedBracket[] = [
			RR_TO_SE_WITH_UNDERGROUND[0],
			{
				...RR_TO_SE_WITH_UNDERGROUND[1],
				startTime: databaseTimestampToInstant(1735689600),
			},
			RR_TO_SE_WITH_UNDERGROUND[2],
		];

		expect(roundTrip(progression)).toEqual(progression);
	});

	test("ignores stale settings of other format types", () => {
		const { brackets, progression } = defaultBracketsFormValues();
		const withStaleSettings = [
			{ ...brackets[0], hasAbDivisions: true, earlyAdvance: true },
		];

		const validated = Progression.validatedBrackets(
			formValuesToInputBrackets(withStaleSettings, progression),
		);

		expect(validated).toEqual([
			{
				name: "Main Bracket",
				type: "double_elimination",
				settings: {},
				requiresCheckIn: false,
			},
		]);
	});

	test("ignores placements and check-in of a bracket sourcing from sign-up", () => {
		const formValues = progressionToFormValues(RR_TO_SE_WITH_UNDERGROUND);
		formValues.progression[2] = {
			...formValues.progression[2],
			source: "SIGN_UP",
		};

		const validated = Progression.validatedBrackets(
			formValuesToInputBrackets(formValues.brackets, formValues.progression),
		);

		expect(Progression.isBrackets(validated)).toBe(true);
		expect((validated as Progression.ParsedBracket[])[2]).toMatchObject({
			sources: undefined,
			requiresCheckIn: false,
		});
	});
});

describe("validateBracketProgressionFormValues", () => {
	test("accepts the default form values", () => {
		expect(validationIssues(defaultBracketsFormValues())).toHaveLength(0);
	});

	test("rejects duplicate tiebreakers", () => {
		const formValues = defaultBracketsFormValues();
		formValues.brackets[0] = {
			...formValues.brackets[0],
			type: "round_robin",
			tiebreakers: ["MAP_RECORD", "MAP_RECORD"],
		};

		expect(validationIssues(formValues).map((issue) => issue.path)).toEqual([
			["brackets", 0, "tiebreakers"],
		]);
	});

	test("attaches unparseable placements to the progression entry", () => {
		const formValues = progressionToFormValues(RR_TO_SE_WITH_UNDERGROUND);
		formValues.progression[1] = {
			...formValues.progression[1],
			sources: [{ bracketIdx: "0", placements: "not placements" }],
		};

		const issues = validationIssues(formValues);

		expect(issues).toHaveLength(1);
		expect(issues[0].path).toEqual(["progression", 1, "sources"]);
		expect(issues[0].message).toBe(
			"tournament:progression.error.PLACEMENTS_PARSE_ERROR",
		);
	});

	test("attaches a duplicate bracket name to both name fields", () => {
		const formValues = progressionToFormValues(RR_TO_SE_WITH_UNDERGROUND);
		formValues.brackets[2] = { ...formValues.brackets[2], name: "Top cut" };

		const issues = validationIssues(formValues);

		expect(issues.map((issue) => issue.path)).toEqual([
			["brackets", 1, "name"],
			["brackets", 2, "name"],
		]);
	});

	test("rejects an out of range source bracket", () => {
		const formValues = progressionToFormValues(RR_TO_SE_WITH_UNDERGROUND);
		formValues.progression[1] = {
			...formValues.progression[1],
			sources: [{ bracketIdx: "10", placements: "1,2" }],
		};

		const issues = validationIssues(formValues);

		expect(issues).toHaveLength(1);
		expect(issues[0].path).toEqual([
			"progression",
			1,
			"sources",
			0,
			"bracketIdx",
		]);
	});

	test("rejects a non-canonical source bracket idx string", () => {
		const formValues = progressionToFormValues(RR_TO_SE_WITH_UNDERGROUND);
		formValues.progression[1] = {
			...formValues.progression[1],
			sources: [{ bracketIdx: "00", placements: "1,2" }],
		};

		const issues = validationIssues(formValues);

		expect(issues).toHaveLength(1);
		expect(issues[0].path).toEqual([
			"progression",
			1,
			"sources",
			0,
			"bracketIdx",
		]);
	});

	test("rejects a bracket sourcing itself", () => {
		const formValues = progressionToFormValues(RR_TO_SE_WITH_UNDERGROUND);
		formValues.progression[1] = {
			...formValues.progression[1],
			sources: [{ bracketIdx: "1", placements: "1,2" }],
		};

		const issues = validationIssues(formValues);

		expect(issues).toHaveLength(1);
		expect(issues[0].path).toEqual([
			"progression",
			1,
			"sources",
			0,
			"bracketIdx",
		]);
	});

	test("rejects the same source bracket twice for one bracket", () => {
		const formValues = progressionToFormValues(RR_TO_SE_WITH_UNDERGROUND);
		formValues.progression[1] = {
			...formValues.progression[1],
			sources: [
				{ bracketIdx: "0", placements: "1,2" },
				{ bracketIdx: "0", placements: "3,4" },
			],
		};

		const issues = validationIssues(formValues);

		expect(issues).toHaveLength(1);
		expect(issues[0].path).toEqual(["progression", 1, "sources"]);
		expect(issues[0].message).toBe(
			"tournament:progression.error.DUPLICATE_SOURCE_BRACKET",
		);
	});
});

describe("formValuesToInputBrackets", () => {
	const TOURNAMENT_START = Temporal.Instant.from("2026-01-10T18:00Z");

	test.each([
		{ why: "before the tournament", hoursAfterStart: -24, kept: false },
		{ why: "at the tournament start", hoursAfterStart: 0, kept: false },
		{ why: "after the tournament start", hoursAfterStart: 24, kept: true },
	])(
		"a follow-up bracket start time $why is kept: $kept",
		({ hoursAfterStart, kept }) => {
			const formValues = progressionToFormValues(RR_TO_SE_WITH_UNDERGROUND);
			const bracketStartTime = TOURNAMENT_START.add({ hours: hoursAfterStart });
			formValues.brackets[1] = {
				...formValues.brackets[1],
				startTime: bracketStartTime,
			};

			const inputBrackets = formValuesToInputBrackets(
				formValues.brackets,
				formValues.progression,
				{ tournamentStartTime: TOURNAMENT_START },
			);

			expect(inputBrackets[1].startTime).toEqual(
				kept ? bracketStartTime : undefined,
			);
		},
	);
});

describe("shiftBracketStartTimes", () => {
	test("moves start times by the duration leaving brackets without one as is", () => {
		const { brackets } = progressionToFormValues([
			RR_TO_SE_WITH_UNDERGROUND[0],
			{
				...RR_TO_SE_WITH_UNDERGROUND[1],
				startTime: databaseTimestampToInstant(1735689600),
			},
			RR_TO_SE_WITH_UNDERGROUND[2],
		]);

		const shifted = shiftBracketStartTimes(
			brackets,
			Temporal.Duration.from({ hours: 7 * 24 }),
		);

		expect(shifted.map((bracket) => bracket.startTime)).toEqual([
			null,
			Temporal.Instant.from("2025-01-08T00:00Z"),
			null,
		]);
	});
});
