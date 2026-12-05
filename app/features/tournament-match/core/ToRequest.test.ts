import { describe, expect, test } from "vitest";
import * as ToRequest from "./ToRequest";

const REQUEST_TEAM_ID = 1;

describe("ToRequest.canRequest", () => {
	const base = {
		helpdeskEnabled: true,
		isFinalized: false,
		matchStatus: "STARTED" as const,
		viewerTeamId: REQUEST_TEAM_ID,
	};

	test.each([
		{ why: "a team member of an ongoing match", args: {}, expected: true },
		{ why: "helpdesk off", args: { helpdeskEnabled: false }, expected: false },
		{
			why: "finalized tournament",
			args: { isFinalized: true },
			expected: false,
		},
		{
			why: "match waiting on a team",
			args: { matchStatus: "PENDING" as const },
			expected: false,
		},
		{
			why: "match over",
			args: { matchStatus: "COMPLETED" as const },
			expected: true,
		},
		{
			why: "viewer not playing",
			args: { viewerTeamId: null },
			expected: false,
		},
	])("$why -> $expected", ({ args, expected }) => {
		expect(ToRequest.canRequest({ ...base, ...args })).toBe(expected);
	});
});
