import { afterEach, describe, expect, test, vi } from "vitest";

const NOW = Temporal.Instant.from("2027-01-15T23:30:00Z").epochMilliseconds;

describe("readTemporalNowFromDate", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	test("the instant follows fake timers", () => {
		vi.useFakeTimers({ now: NOW });
		vi.advanceTimersByTime(1500);

		expect(String(Temporal.Now.instant())).toBe("2027-01-15T23:30:01.5Z");
	});

	test("the instant follows vi.setSystemTime without fake timers", () => {
		vi.setSystemTime(NOW);

		expect(Temporal.Now.instant().epochMilliseconds).toBe(NOW);
	});

	test.each([
		["zonedDateTimeISO", "2027-01-16T08:30:00+09:00[Asia/Tokyo]"],
		["plainDateTimeISO", "2027-01-16T08:30:00"],
		["plainDateISO", "2027-01-16"],
		["plainTimeISO", "08:30:00"],
	] as const)("%s is read in the given time zone", (method, expected) => {
		vi.useFakeTimers({ now: NOW });

		expect(String(Temporal.Now[method]("Asia/Tokyo"))).toBe(expected);
	});

	test("returns to the real time with the real timers", () => {
		vi.useFakeTimers({ now: NOW });
		vi.useRealTimers();

		expect(
			// biome-ignore lint/plugin: what Vitest's fake timers replace
			Math.abs(Temporal.Now.instant().epochMilliseconds - Date.now()),
		).toBeLessThan(1000);
	});
});
