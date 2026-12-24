import { describe, expect, test } from "vitest";
import * as RevalidateScopes from "./RevalidateScopes";

describe("RevalidateScopes.wider", () => {
	test.each([
		{ a: "MATCH_RESULTS", b: "MATCH_RESULTS", expected: "MATCH_RESULTS" },
		{ a: "MATCH_RESULTS", b: "BRACKET_PROGRESS", expected: "BRACKET_PROGRESS" },
		{ a: "BRACKET_PROGRESS", b: "MATCH_RESULTS", expected: "BRACKET_PROGRESS" },
		{ a: "REPORTED_WEAPONS", b: "MATCH_RESULTS", expected: "MATCH_RESULTS" },
		{ a: "BRACKET_PROGRESS", b: undefined, expected: undefined },
		{ a: undefined, b: "MATCH_RESULTS", expected: undefined },
	] as const)("$a and $b: $expected", ({ a, b, expected }) => {
		expect(RevalidateScopes.wider(a, b)).toBe(expected);
	});
});

describe("RevalidateScopes.isWithin", () => {
	test.each([
		{ scope: "MATCH_RESULTS", outer: "MATCH_RESULTS", expected: true },
		{ scope: "MATCH_RESULTS", outer: "BRACKET_PROGRESS", expected: true },
		{ scope: "BRACKET_PROGRESS", outer: "BRACKET_PROGRESS", expected: true },
		{ scope: "BRACKET_PROGRESS", outer: "MATCH_RESULTS", expected: false },
		{ scope: "REPORTED_WEAPONS", outer: "MATCH_RESULTS", expected: true },
		{ scope: "MATCH_RESULTS", outer: "REPORTED_WEAPONS", expected: false },
		{ scope: undefined, outer: "BRACKET_PROGRESS", expected: false },
	] as const)(
		"$scope within $outer: $expected",
		({ scope, outer, expected }) => {
			expect(RevalidateScopes.isWithin(scope, outer)).toBe(expected);
		},
	);
});
