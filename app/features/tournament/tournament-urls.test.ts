import { describe, expect, test } from "vitest";
import { tournamentLandingPage } from "./tournament-urls";

describe("tournamentLandingPage", () => {
	test.each([
		{ status: "UPCOMING" as const, expected: "/to/1/info" },
		{ status: "ONGOING" as const, expected: "/to/1/brackets" },
		{ status: "FINISHED" as const, expected: "/to/1/results" },
		{ status: null, expected: "/to/1" },
	])("opens $expected when the status is $status", ({ status, expected }) => {
		expect(tournamentLandingPage({ tournamentId: 1, status })).toBe(expected);
	});
});
