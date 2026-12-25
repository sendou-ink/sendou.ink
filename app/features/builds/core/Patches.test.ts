import { afterEach, describe, expect, test } from "vitest";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import * as Patches from "./Patches";

const at = (isoTime: string) => dateToDatabaseTimestamp(new Date(isoTime));

describe("Patches.ofTimestamp", () => {
	test.each([
		{ why: "the release day of a patch", date: "2026-06-10", patch: "11.2.0" },
		{ why: "the day before a patch", date: "2026-06-09", patch: "11.1.0" },
		{ why: "after the newest patch", date: "2030-01-01", patch: "12.0.0" },
		{ why: "the game's launch day", date: "2022-09-09", patch: "1.1.0" },
		{ why: "before every patch", date: "2022-01-01", patch: null },
	])("$why → $patch", ({ date, patch }) => {
		expect(Patches.ofTimestamp(at(`${date}T12:00:00Z`))).toBe(patch);
	});

	describe("in any timezone", () => {
		const originalTimezone = process.env.TZ;

		afterEach(() => {
			if (originalTimezone === undefined) {
				delete process.env.TZ;
			} else {
				process.env.TZ = originalTimezone;
			}
		});

		test.each(["UTC", "America/Los_Angeles", "Pacific/Auckland"])(
			"%s gets the patch of the UTC date",
			(timezone) => {
				process.env.TZ = timezone;

				expect(Patches.ofTimestamp(at("2026-06-09T23:30:00Z"))).toBe("11.1.0");
				expect(Patches.ofTimestamp(at("2026-06-10T00:30:00Z"))).toBe("11.2.0");
			},
		);
	});
});
