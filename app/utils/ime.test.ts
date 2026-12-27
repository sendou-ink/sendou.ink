import { describe, expect, test } from "vitest";
import { isComposing } from "./ime";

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
