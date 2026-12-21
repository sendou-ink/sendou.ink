import * as v from "valibot";
import { describe, expect, test } from "vitest";
import {
	actuallyNonEmptyStringOrNull,
	actualNumber,
	hasZalgo,
	hexCodeWithoutAlpha,
	isValidFriendCode,
	normalizeFriendCode,
	timeString,
} from "./schema";

describe("actualNumber", () => {
	test.each([
		{ why: "numeric string", input: "40", expected: 40 },
		{ why: "number", input: 0, expected: 0 },
		{ why: "empty string", input: "", expected: undefined },
		{ why: "null, not 0", input: null, expected: undefined },
		{ why: "undefined", input: undefined, expected: undefined },
		{ why: "non-numeric string", input: "abc", expected: undefined },
	])("$why", ({ input, expected }) => {
		expect(actualNumber(input)).toBe(expected);
	});
});

describe("isValidFriendCode", () => {
	test.each([
		{ why: "dashes between groups", value: "1234-5678-9012" },
		{ why: "no separators", value: "123456789012" },
		{ why: "the SW- prefix", value: "SW-1234-5678-9012" },
		{ why: "a lowercase prefix", value: "sw-1234-5678-9012" },
		{ why: "spaces between groups", value: "1234 5678 9012" },
		{ why: "separators in odd places", value: "12 34-5678 90-12" },
		{ why: "a space after the prefix", value: "SW - 1234 5678 9012" },
	])("accepts $why", ({ value }) => {
		expect(isValidFriendCode(value)).toBe(true);
	});

	test.each([
		{ why: "too few digits", value: "1234-5678-901" },
		{ why: "too many digits", value: "1234-5678-90123" },
		{ why: "other characters", value: "1234.5678.9012" },
		{ why: "letters", value: "hello" },
		{ why: "a prefix in the middle", value: "1234-SW-5678-9012" },
	])("rejects $why", ({ value }) => {
		expect(isValidFriendCode(value)).toBe(false);
	});
});

describe("normalizeFriendCode", () => {
	test("returns well formatted friend code as is", () => {
		expect(normalizeFriendCode("1234-5678-9012")).toBe("1234-5678-9012");
	});

	test("handles no dashes", () => {
		expect(normalizeFriendCode("123456789012")).toBe("1234-5678-9012");
	});

	test("handles SW-suffix", () => {
		expect(normalizeFriendCode("SW-1234-5678-9012")).toBe("1234-5678-9012");
	});

	test("handles a mix", () => {
		expect(normalizeFriendCode("SW-1234-56789012")).toBe("1234-5678-9012");
	});

	test("drops spaces wherever they are", () => {
		expect(normalizeFriendCode("SW 12 34 5678-90 12")).toBe("1234-5678-9012");
	});
});

describe("hasZalgo", () => {
	test("returns true for text containing Zalgo characters", () => {
		expect(hasZalgo("z͎͗ͣḁ̵̑l̉̃ͦg̐̓̒o͓̔ͥ")).toBe(true);
	});

	test("returns false for text without Zalgo characters", () => {
		expect(hasZalgo("normal text")).toBe(false);
	});

	test("returns false for an empty string", () => {
		expect(hasZalgo("")).toBe(false);
	});

	test("returns false for text with special but non-Zalgo characters", () => {
		expect(hasZalgo("!@#$%^&*()")).toBe(false);
	});

	test("accepts japanese characters", () => {
		expect(hasZalgo("こんにちは")).toBe(false);
	});

	test("returns a stable result when called repeatedly with the same input", () => {
		const withCombiningMark = "á"; // "á" as base letter + single combining accent

		expect(hasZalgo(withCombiningMark)).toBe(true);
		expect(hasZalgo(withCombiningMark)).toBe(true);
	});
});

describe("actuallyNonEmptyStringOrNull", () => {
	test("returns null for an empty string", () => {
		expect(actuallyNonEmptyStringOrNull("")).toBeNull();
	});

	test("returns null for a string with only spaces", () => {
		expect(actuallyNonEmptyStringOrNull("    ")).toBeNull();
	});

	test("returns trimmed string for a string with visible characters and spaces", () => {
		expect(actuallyNonEmptyStringOrNull("  hello world  ")).toBe("hello world");
	});

	test("removes invisible characters and trims", () => {
		expect(actuallyNonEmptyStringOrNull("​​​​test​​​​")).toBe("test");
	});

	test("returns original value if not a string", () => {
		expect(actuallyNonEmptyStringOrNull(123)).toBe(123);
		expect(actuallyNonEmptyStringOrNull(null)).toBe(null);
		expect(actuallyNonEmptyStringOrNull(undefined)).toBe(undefined);
		expect(actuallyNonEmptyStringOrNull({})).toEqual({});
	});

	test("returns null for a string with only zero width spaces", () => {
		expect(actuallyNonEmptyStringOrNull("​​​​​​​​​​")).toBeNull();
	});

	test("returns null for a string with only tag space emoji", () => {
		expect(actuallyNonEmptyStringOrNull("󠀠󠀠󠀠󠀠󠀠")).toBeNull();
	});

	test("returns null for a string with only Hangul Filler", () => {
		expect(actuallyNonEmptyStringOrNull("\u3164")).toBeNull();
		expect(actuallyNonEmptyStringOrNull("ㅤㅤㅤ")).toBeNull();
	});

	test("returns null for other invisible characters", () => {
		expect(actuallyNonEmptyStringOrNull("\u115F")).toBeNull();
		expect(actuallyNonEmptyStringOrNull("\u1160")).toBeNull();
		expect(actuallyNonEmptyStringOrNull("\uFEFF")).toBeNull();
		expect(actuallyNonEmptyStringOrNull("\u2060")).toBeNull();
	});

	test("returns null for a string with only soft hyphens", () => {
		expect(actuallyNonEmptyStringOrNull("\u00AD")).toBeNull();
		expect(actuallyNonEmptyStringOrNull("\u00AD\u00AD\u00AD")).toBeNull();
	});

	test("returns null for a string with only braille blanks", () => {
		expect(actuallyNonEmptyStringOrNull("\u2800")).toBeNull();
		expect(actuallyNonEmptyStringOrNull("\u2800\u2800\u2800\u2800")).toBeNull();
	});

	test("returns null for a string with only variation selectors", () => {
		expect(actuallyNonEmptyStringOrNull("\ufe0e")).toBeNull();
		expect(actuallyNonEmptyStringOrNull("\ufe0e\ufe0e")).toBeNull();
	});

	test.each([
		{ why: "arabic letter mark", value: "\u061C" },
		{ why: "right-to-left override", value: "\u202E" },
		{ why: "bidi isolates", value: "\u2066\u2067\u2068\u2069" },
		{ why: "halfwidth hangul filler", value: "\uFFA0" },
		{ why: "khmer inherent vowels", value: "\u17B4\u17B5" },
		{ why: "mongolian vowel separator", value: "\u180E" },
		{ why: "unassigned ignorables between spaces", value: "\uFFF4 \uFFF4" },
		{ why: "control characters", value: "\u0001\u001F\u0085" },
		{ why: "interlinear annotation marks", value: "\uFFF9\uFFFA\uFFFB" },
	])(
		"returns null for a string with only invisible characters ($why)",
		({ value }) => {
			expect(actuallyNonEmptyStringOrNull(value)).toBeNull();
		},
	);

	test.each([
		{ why: "two-dot shinnyo tsuji", value: "辻\u{E0100}" },
		{ why: "katsuragi with variant kuzu", value: "葛\u{E0100}城" },
	])(
		"keeps the ideographic variation selector of a kanji ($why)",
		({ value }) => {
			expect(actuallyNonEmptyStringOrNull(value)).toBe(value);
		},
	);

	test.each([
		{ why: "alone", value: "\u{E0100}", expected: null },
		{ why: "after a latin letter", value: "a\u{E0100}", expected: "a" },
		{
			why: "repeated after a kanji",
			value: "辻\u{E0100}\u{E0101}",
			expected: "辻\u{E0100}",
		},
	])(
		"removes an ideographic variation selector that selects no kanji ($why)",
		({ value, expected }) => {
			expect(actuallyNonEmptyStringOrNull(value)).toBe(expected);
		},
	);

	test("keeps tabs and line breaks", () => {
		expect(actuallyNonEmptyStringOrNull("line 1\r\n\tline 2")).toBe(
			"line 1\r\n\tline 2",
		);
	});

	test("removes bidi controls around visible text", () => {
		expect(actuallyNonEmptyStringOrNull("\u202Etest\u061C")).toBe("test");
	});

	test.each([
		{
			why: "scotland flag",
			value:
				"\ud83c\udff4\udb40\udc67\udb40\udc62\udb40\udc73\udb40\udc63\udb40\udc74\udb40\udc7f",
		},
		{
			why: "rainbow flag",
			value: "she/her \ud83c\udff3\ufe0f\u200d\ud83c\udf08",
		},
		{ why: "transgender flag", value: "\ud83c\udff3\ufe0f\u200d\u26a7\ufe0f" },
		{
			why: "family",
			value: "\ud83d\udc68\u200d\ud83d\udc69\u200d\ud83d\udc67",
		},
		{ why: "emoji presentation heart", value: "GG \u2764\ufe0f" },
		{ why: "keycap", value: "1\ufe0f\u20e3 2\ufe0f\u20e3 #\ufe0f\u20e3" },
	])("keeps the joiners and selectors of an emoji ($why)", ({ value }) => {
		expect(actuallyNonEmptyStringOrNull(value)).toBe(value);
	});
});

describe("hexCodeWithoutAlpha", () => {
	test("accepts valid 3 and 6 digit hex colors", () => {
		expect(v.safeParse(hexCodeWithoutAlpha, "#fff").success).toBe(true);
		expect(v.safeParse(hexCodeWithoutAlpha, "#FFF").success).toBe(true);
		expect(v.safeParse(hexCodeWithoutAlpha, "#abc").success).toBe(true);
		expect(v.safeParse(hexCodeWithoutAlpha, "#ffffff").success).toBe(true);
		expect(v.safeParse(hexCodeWithoutAlpha, "#a1b2c3").success).toBe(true);
	});

	test("rejects strings that are not valid hex colors", () => {
		expect(v.safeParse(hexCodeWithoutAlpha, "#fff99").success).toBe(false);
		expect(v.safeParse(hexCodeWithoutAlpha, "#abc12").success).toBe(false);
		expect(v.safeParse(hexCodeWithoutAlpha, "#12345").success).toBe(false);
		expect(v.safeParse(hexCodeWithoutAlpha, "#ffffff99").success).toBe(false);
	});

	test("rejects alpha (4 and 8 digit) hex colors", () => {
		expect(v.safeParse(hexCodeWithoutAlpha, "#ffff").success).toBe(false);
		expect(v.safeParse(hexCodeWithoutAlpha, "#ffffffff").success).toBe(false);
	});
});

describe("timeString", () => {
	test("accepts valid time in HH:MM format", () => {
		expect(v.safeParse(timeString, "00:00").success).toBe(true);
		expect(v.safeParse(timeString, "12:30").success).toBe(true);
		expect(v.safeParse(timeString, "23:59").success).toBe(true);
	});

	test("accepts times with leading zeros", () => {
		expect(v.safeParse(timeString, "01:05").success).toBe(true);
		expect(v.safeParse(timeString, "09:00").success).toBe(true);
	});

	test("rejects invalid hour values", () => {
		expect(v.safeParse(timeString, "24:00").success).toBe(false);
		expect(v.safeParse(timeString, "25:30").success).toBe(false);
		expect(v.safeParse(timeString, "99:00").success).toBe(false);
	});

	test("rejects invalid minute values", () => {
		expect(v.safeParse(timeString, "12:60").success).toBe(false);
		expect(v.safeParse(timeString, "12:99").success).toBe(false);
	});

	test("rejects malformed time strings", () => {
		expect(v.safeParse(timeString, "1:30").success).toBe(false);
		expect(v.safeParse(timeString, "12:3").success).toBe(false);
		expect(v.safeParse(timeString, "12-30").success).toBe(false);
		expect(v.safeParse(timeString, "1230").success).toBe(false);
		expect(v.safeParse(timeString, "12:30:00").success).toBe(false);
	});

	test("rejects non-string values", () => {
		expect(v.safeParse(timeString, 1230).success).toBe(false);
		expect(v.safeParse(timeString, null).success).toBe(false);
		expect(v.safeParse(timeString, undefined).success).toBe(false);
	});

	test("rejects empty string", () => {
		expect(v.safeParse(timeString, "").success).toBe(false);
	});
});
