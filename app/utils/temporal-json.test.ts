import { describe, expect, test } from "vitest";
import { parseWithTemporal, stringifyWithTemporal } from "./temporal-json";

describe("stringifyWithTemporal", () => {
	test.each([
		Temporal.Instant.from("2027-01-01T10:20:30.123456789Z"),
		Temporal.PlainDate.from("2027-01-01"),
		Temporal.PlainDateTime.from("2027-01-01T10:20"),
		Temporal.PlainYearMonth.from("2027-01"),
		Temporal.ZonedDateTime.from("2027-01-01T10:20[Europe/Helsinki]"),
		Temporal.Duration.from({ hours: 2 }),
	])("%s reads back as the same type and value", (value) => {
		const { at } = parseWithTemporal(stringifyWithTemporal({ at: value })) as {
			at: typeof value;
		};

		expect(at).toBeInstanceOf(value.constructor);
		expect(String(at)).toBe(String(value));
	});

	test("finds values nested in arrays and objects as well as the value itself", () => {
		const instant = Temporal.Instant.from("2027-01-01T00:00:00Z");

		expect(
			parseWithTemporal(stringifyWithTemporal([{ at: [instant] }])),
		).toEqual([{ at: [expect.any(Temporal.Instant)] }]);
		expect(parseWithTemporal(stringifyWithTemporal(instant))).toBeInstanceOf(
			Temporal.Instant,
		);
	});

	test("writes the fields next to one as JSON does", () => {
		const fields = {
			url: new URL("https://sendou.ink/u"),
			gone: undefined,
			list: [undefined, 1],
		};
		const at = Temporal.Instant.from("2027-01-01T00:00:00Z");

		const json = stringifyWithTemporal({ fields, at });

		expect(JSON.stringify(JSON.parse(json).fields)).toBe(
			JSON.stringify(fields),
		);
	});

	test("writes what holds no Temporal object as plain JSON", () => {
		const value = {
			id: 1,
			text: "2027-01-01T00:00:00Z",
			gone: undefined,
			list: [null, { ok: true }],
		};

		expect(stringifyWithTemporal(value)).toBe(JSON.stringify(value));
	});
});

describe("parseWithTemporal", () => {
	test.each([
		{ why: "malformed JSON", json: "{" },
		{ why: "a malformed value", json: '{"$temporal":["Instant","soon"]}' },
		{ why: "an unknown type", json: '{"$temporal":["Now","2027-01-01"]}' },
	])("throws for $why", ({ json }) => {
		expect(() => parseWithTemporal(json)).toThrow();
	});
});
