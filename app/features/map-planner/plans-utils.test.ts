import { describe, expect, test } from "vitest";
import * as PlanDocument from "./core/PlanDocument";
import { isComposing, planFileName } from "./plans-utils";

describe("planFileName", () => {
	test.each([
		{
			stageId: 9,
			mode: "SZ",
			expected: "plan-sturgeon-shipyard-SZ-2026-11-21",
		},
		{
			stageId: 6,
			mode: "RM",
			expected: "plan-museum-d-alfonsino-RM-2026-11-21",
		},
		{
			stageId: 24,
			mode: "TW",
			expected: "plan-urchin-underpass-TW-2026-11-21",
		},
		{
			stageId: null,
			mode: "SZ",
			expected: "plan-blank-SZ-2026-11-21",
		},
	] as const)("$expected", ({ stageId, mode, expected }) => {
		expect(
			planFileName(
				PlanDocument.empty({ stageId, mode }),
				Temporal.PlainDate.from("2026-11-21"),
			),
		).toBe(expected);
	});
});

describe("isComposing", () => {
	test.each([
		{
			why: "a plain key press",
			isComposing: false,
			keyCode: 13,
			expected: false,
		},
		{
			why: "a key press during composition",
			isComposing: true,
			keyCode: 13,
			expected: true,
		},
		{
			why: "Safari's key press ending a composition",
			isComposing: false,
			keyCode: 229,
			expected: true,
		},
	])("$why", ({ isComposing: composing, keyCode, expected }) => {
		expect(isComposing({ isComposing: composing, keyCode })).toBe(expected);
	});
});
