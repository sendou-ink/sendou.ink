import { describe, expect, test } from "vitest";
import type { Tables } from "~/db/tables";
import * as TournamentDuration from "./TournamentDuration.server";

const STARTS_AT = Temporal.Instant.from("2027-01-15T08:00Z");

const tournament = {
	name: "In The Zone 30",
	organizationId: null,
	startsAt: STARTS_AT,
	minMembersPerTeam: 4,
	bracketTypes: ["double_elimination" as const],
	teamCount: 8,
};

const DOUBLE_ELIMINATION: Array<Tables["TournamentStage"]["type"]> = [
	"double_elimination",
];
const GROUPS_TO_TOP_CUT: Array<Tables["TournamentStage"]["type"]> = [
	"round_robin",
	"single_elimination",
];

/** Estimated length in hours of a tournament expected to draw `teamCount` teams. */
const lengthOf = ({
	teamCount,
	...settings
}: {
	minMembersPerTeam: number;
	bracketTypes: Array<Tables["TournamentStage"]["type"]>;
	teamCount: number;
}) =>
	STARTS_AT.until(
		TournamentDuration.estimatedEndsAtWith(
			{ ...tournament, ...settings },
			() => teamCount,
		),
	).total("hours");

describe("TournamentDuration.estimatedEndsAtWith", () => {
	test.each([
		{
			why: "regular 4v4",
			minMembersPerTeam: 4,
			bracketTypes: DOUBLE_ELIMINATION,
			teamCount: 16,
			expected: 4,
		},
		{
			why: "large 4v4",
			minMembersPerTeam: 4,
			bracketTypes: GROUPS_TO_TOP_CUT,
			teamCount: 32,
			expected: 4.5,
		},
		{
			why: "single elimination only is the short outlier",
			minMembersPerTeam: 4,
			bracketTypes: ["single_elimination"] as const,
			teamCount: 16,
			expected: 2,
		},
		{
			why: "single elimination feeding from groups is not the outlier",
			minMembersPerTeam: 4,
			bracketTypes: GROUPS_TO_TOP_CUT,
			teamCount: 16,
			expected: 4,
		},
		{
			why: "1v1",
			minMembersPerTeam: 1,
			bracketTypes: DOUBLE_ELIMINATION,
			teamCount: 16,
			expected: 2.5,
		},
		{
			why: "2v2",
			minMembersPerTeam: 2,
			bracketTypes: DOUBLE_ELIMINATION,
			teamCount: 16,
			expected: 2.5,
		},
		{
			why: "3v3 stays small-sized regardless of team count",
			minMembersPerTeam: 3,
			bracketTypes: DOUBLE_ELIMINATION,
			teamCount: 64,
			expected: 2.5,
		},
		{
			why: "small-sized single elimination only",
			minMembersPerTeam: 1,
			bracketTypes: ["single_elimination"] as const,
			teamCount: 8,
			expected: 2,
		},
	])(
		"ends $expected seconds after the start for $why",
		({ minMembersPerTeam, bracketTypes, teamCount, expected }) => {
			expect(
				lengthOf({
					minMembersPerTeam,
					bracketTypes: [...bracketTypes],
					teamCount,
				}),
			).toBe(expected);
		},
	);

	test("sizes the estimate by the expected team count, not the registered one", () => {
		const expectingLargeTurnout = () => 64;

		expect(
			TournamentDuration.estimatedEndsAtWith(tournament, expectingLargeTurnout),
		).toEqual(STARTS_AT.add({ hours: 4, minutes: 30 }));
	});
});

describe("TournamentDuration.MAX_ESTIMATE_SECONDS", () => {
	test("no estimate exceeds MAX_ESTIMATE_SECONDS", () => {
		for (const minMembersPerTeam of [1, 2, 3, 4]) {
			for (const bracketTypes of [
				DOUBLE_ELIMINATION,
				GROUPS_TO_TOP_CUT,
				["single_elimination" as const],
			]) {
				for (const teamCount of [4, 16, 32, 100]) {
					expect(
						lengthOf({ minMembersPerTeam, bracketTypes, teamCount }),
					).toBeLessThanOrEqual(TournamentDuration.MAX_ESTIMATE_SECONDS);
				}
			}
		}
	});
});

describe("TournamentDuration.estimatedEndsAt", () => {
	test("a tournament outside any series is estimated by its registered teams", async () => {
		expect(await TournamentDuration.estimatedEndsAt(tournament)).toEqual(
			STARTS_AT.add({ hours: 4 }),
		);
	});
});
