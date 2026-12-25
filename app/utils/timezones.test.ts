import { describe, expect, test } from "vitest";
import { selectableTimezone } from "./timezones";

describe("selectableTimezone", () => {
	test.each([
		["Europe/Helsinki", "Europe/Helsinki"],
		["Asia/Calcutta", "Asia/Kolkata"],
		["America/Buenos_Aires", "America/Argentina/Buenos_Aires"],
		["America/Indianapolis", "America/Indiana/Indianapolis"],
		["Etc/GMT+5", "Africa/Abidjan"],
	])("%s is %s", (timezone, expected) => {
		expect(selectableTimezone(timezone)).toBe(expected);
	});
});
