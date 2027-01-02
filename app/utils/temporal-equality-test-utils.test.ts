import { describe, expect, test } from "vitest";

describe("compareTemporalByValue", () => {
	test.each([
		["Instant", "2027-01-01T00:00:00Z", "2027-01-01T00:00:01Z"],
		["PlainDate", "2027-01-01", "2027-01-02"],
		["PlainYearMonth", "2027-01", "2027-02"],
		["Duration", "PT1H", "PT2H"],
	] as const)("matchers tell two values of %s apart", (type, value, other) => {
		const row = { at: Temporal[type].from(value) };
		const same = { at: Temporal[type].from(value) };
		const different = { at: Temporal[type].from(other) };

		expect(row).toMatchObject(same);
		expect(row).toEqual(same);
		expect(row).toStrictEqual(same);
		expect(row).not.toMatchObject(different);
		expect(row).not.toEqual(different);
		expect(row).not.toStrictEqual(different);
	});

	test("asymmetric matchers still match", () => {
		expect({ at: Temporal.Now.instant() }).toMatchObject({
			at: expect.any(Temporal.Instant),
		});
	});
});
