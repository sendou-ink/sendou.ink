import * as v from "valibot";
import { describe, expect, test } from "vitest";
import * as Fields from "./fields";
import {
	datetime,
	plainDate,
	textField,
	textFieldOptional,
	weaponSelect,
	weaponSelectOptional,
} from "./fields";

describe("textField", () => {
	const urlSchema = textField({ validate: "url", maxLength: 30 });

	test.each([
		["https://sendou.ink", true, "https URL"],
		["http://sendou.ink", true, "http URL"],
		["javascript:alert(1)", false, "javascript URL"],
		["JavaScript:alert(1)", false, "javascript URL with mixed case protocol"],
		["data:text/html,<script>alert(1)</script>", false, "data URL"],
		["not a url", false, "not a URL at all"],
		["https://sendou.ink/aaaaaaaaaaaaaaaaaaaaaa", false, "URL over maxLength"],
	])("%s -> %s (%s)", (input, expected) => {
		expect(v.safeParse(urlSchema, input).success).toBe(expected);
	});
});

describe("textFieldOptional", () => {
	const urlSchema = textFieldOptional({ validate: "url", maxLength: 30 });

	test.each([
		["https://sendou.ink", true, "https URL"],
		["javascript:alert(1)", false, "javascript URL"],
		["https://sendou.ink/aaaaaaaaaaaaaaaaaaaaaa", false, "URL over maxLength"],
	])("%s -> %s (%s)", (input, expected) => {
		expect(v.safeParse(urlSchema, input).success).toBe(expected);
	});

	test.each([
		{ input: "", why: "empty string" },
		{ input: undefined, why: "missing value" },
	])("parses to null ($why)", ({ input }) => {
		expect(v.parse(urlSchema, input)).toBeNull();
	});
});

describe("datetime", () => {
	const NOW = Temporal.Instant.from("2027-01-01T12:00:00Z");
	const schema = datetime({
		label: "labels.date",
		min: () => NOW,
		max: () => NOW.add({ hours: 1 }),
		maxMessage: "errors.dateTooFarInFuture",
	});

	test.each([
		{ why: "at the earliest time", value: NOW, expected: undefined },
		{
			why: "at the latest time",
			value: NOW.add({ hours: 1 }),
			expected: undefined,
		},
		{
			why: "before the earliest",
			value: NOW.subtract({ seconds: 1 }),
			expected: "forms:errors.dateTooEarly",
		},
		{
			why: "after the latest",
			value: NOW.add({ minutes: 61 }),
			expected: "forms:errors.dateTooFarInFuture",
		},
		{ why: "missing", value: null, expected: "forms:errors.required" },
		{
			why: "an ISO string",
			value: NOW.toString(),
			expected: "forms:errors.required",
		},
	])("$why -> $expected", ({ value, expected }) => {
		expect(v.safeParse(schema, value).issues?.[0].message).toBe(expected);
	});

	test("is between the first Splatoon and 2030 by default", () => {
		const unbounded = datetime({ label: "labels.date" });
		const isValid = (iso: string) =>
			v.safeParse(unbounded, Temporal.Instant.from(iso)).success;

		expect(isValid("2015-05-27T23:59Z")).toBe(false);
		expect(isValid("2015-05-28T00:00Z")).toBe(true);
		expect(isValid("2030-05-28T00:01Z")).toBe(false);
	});
});

describe("plainDate", () => {
	const schema = plainDate({
		label: "labels.date",
		min: () => Temporal.PlainDate.from("2026-09-01"),
		max: () => Temporal.PlainDate.from("2026-09-30"),
	});

	test.each([
		{ why: "the earliest day", input: "2026-09-01", success: true },
		{ why: "the latest day", input: "2026-09-30", success: true },
		{ why: "the day before the earliest", input: "2026-08-31", success: false },
		{ why: "the day after the latest", input: "2026-10-01", success: false },
	])("$why -> $success", ({ input, success }) => {
		expect(v.safeParse(schema, Temporal.PlainDate.from(input)).success).toBe(
			success,
		);
	});

	test("rejects a missing value", () => {
		expect(v.safeParse(schema, null).success).toBe(false);
	});
});

describe("weaponSelect", () => {
	const schema = weaponSelect({ label: "labels.weapon" });

	test.each([
		{ why: "a weapon", input: 40, success: true },
		{ why: "weapon id 0", input: 0, success: true },
		{ why: "nothing picked", input: null, success: false },
	])("$why -> $success", ({ input, success }) => {
		expect(v.safeParse(schema, input).success).toBe(success);
	});
});

describe("weaponSelectOptional", () => {
	const schema = weaponSelectOptional({ label: "labels.weapon" });

	test.each([
		{ why: "a weapon", input: 40, output: 40 },
		{ why: "cleared", input: null, output: undefined },
		{ why: "never set", input: undefined, output: undefined },
	])("$why -> $output", ({ input, output }) => {
		const result = v.safeParse(schema, input);

		expect(result.success).toBe(true);
		expect(result.output).toBe(output);
	});
});

/** Every optional builder, a new one is a type error here until it is added. */
const OPTIONAL_FIELDS: Record<
	Extract<keyof typeof Fields, `${string}Optional`>,
	v.GenericSchema
> = {
	textFieldOptional: Fields.textFieldOptional({ maxLength: 10 }),
	numberFieldOptional: Fields.numberFieldOptional({}),
	textAreaOptional: Fields.textAreaOptional({ maxLength: 10 }),
	selectOptional: Fields.selectOptional({
		label: "labels.name",
		items: [{ label: () => "A", value: "A" }],
	}),
	selectDynamicOptional: Fields.selectDynamicOptional({ label: "labels.name" }),
	dualSelectOptional: Fields.dualSelectOptional({
		fields: [
			{ items: [{ label: () => "A", value: "A" }] },
			{ items: [{ label: () => "A", value: "A" }] },
		],
	}),
	datetimeOptional: Fields.datetimeOptional({ label: "labels.date" }),
	idConstantOptional: Fields.idConstantOptional(),
	timeRangeOptional: Fields.timeRangeOptional({ label: "labels.name" }),
	userSearchOptional: Fields.userSearchOptional({ label: "labels.name" }),
	tournamentSearchOptional: Fields.tournamentSearchOptional({
		label: "labels.name",
	}),
	teamSearchOptional: Fields.teamSearchOptional({ label: "labels.name" }),
	addressSearchOptional: Fields.addressSearchOptional({ label: "labels.name" }),
	mapPoolOptional: Fields.mapPoolOptional({ label: "labels.name" }),
	weaponSelectOptional: Fields.weaponSelectOptional({ label: "labels.name" }),
};

describe("optional fields", () => {
	const fields = Object.entries(OPTIONAL_FIELDS);

	test.each(fields)("%s accepts being left untouched", (_, schema) => {
		const untouched = Fields.getFormFieldMetadata(
			schema as never,
		)?.initialValue;

		expect(v.safeParse(schema, untouched).issues).toBeUndefined();
	});

	test.each(fields)("%s accepts a missing key", (_, schema) => {
		expect(v.safeParse(v.object({ field: schema }), {}).issues).toBeUndefined();
	});
});
