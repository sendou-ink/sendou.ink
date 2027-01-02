import { describe, expect, test } from "vitest";
import { withoutUndefined } from "./without-undefined";

describe("withoutUndefined", () => {
	test("leaves out undefined fields at every level", () => {
		const result = withoutUndefined({
			name: "a",
			bio: undefined,
			rounds: [{ count: 3, pickBan: undefined }],
			nested: { kept: null, dropped: undefined },
		});

		expect(result).toStrictEqual({
			name: "a",
			rounds: [{ count: 3 }],
			nested: { kept: null },
		});
	});

	test("keeps an array's undefined items, so the others stay in their place", () => {
		expect(withoutUndefined([1, undefined, 3])).toStrictEqual([
			1,
			undefined,
			3,
		]);
	});

	test.each([
		["Temporal.Instant", Temporal.Instant.from("2027-01-01T12:00:00Z")],
		["Date", Temporal.Instant.from("2027-01-01T12:00:00Z")],
		["Set", new Set([1])],
		["Blob", new Blob(["a"])],
	])("keeps a %s as the same object", (_type, value) => {
		expect(withoutUndefined({ value }).value).toBe(value);
	});
});
