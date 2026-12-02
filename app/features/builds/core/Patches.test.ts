import { describe, expect, test } from "vitest";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import * as Patches from "./Patches";

const atNoon = (date: string) =>
	dateToDatabaseTimestamp(new Date(`${date}T12:00:00`));

describe("Patches.ofTimestamp", () => {
	test.each([
		{ why: "the release day of a patch", date: "2026-06-10", patch: "11.2.0" },
		{ why: "the day before a patch", date: "2026-06-09", patch: "11.1.0" },
		{ why: "after the newest patch", date: "2030-01-01", patch: "12.0.0" },
		{ why: "the game's launch day", date: "2022-09-09", patch: "1.1.0" },
		{ why: "before every patch", date: "2022-01-01", patch: null },
	])("$why → $patch", ({ date, patch }) => {
		expect(Patches.ofTimestamp(atNoon(date))).toBe(patch);
	});
});
