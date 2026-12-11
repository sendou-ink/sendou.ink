import { describe, expect, test } from "vitest";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import * as CoachPlan from "../../core/CoachPlan";
import type {
	ScannerMatch,
	ScannerMatchObjectiveSample,
	ScannerMatchPlayer,
	ScannerMatchPlayerFlags,
} from "../../core/scanner-match";

const NONE: ScannerMatchPlayerFlags = [false, false, false, false];
/** Splat Zones on it has two zones */
const TWO_ZONE_STAGE = 12;

function player(name: string | null, weaponId: MainWeaponId | null) {
	return {
		name,
		weaponId,
		paint: null,
		ka: null,
		d: null,
		s: null,
	} satisfies ScannerMatchPlayer;
}

function match(overrides: Partial<ScannerMatch> = {}): ScannerMatch {
	return {
		startsAt: 0,
		endsAt: 300,
		playedAt: null,
		lobby: "PRIVATE",
		mode: "SZ",
		stage: TWO_ZONE_STAGE,
		matchScores: null,
		replayCode: null,
		cast: false,
		objective: null,
		playerStatus: null,
		kills: [],
		teams: [
			{ players: [player("Me", 40), player("Mate", 10)] },
			{ players: [player("Foe", 200), player(null, null)] },
		],
		winner: null,
		pov: { team: 0, index: 0 },
		...overrides,
	};
}

function objectiveSample(
	patch: Partial<ScannerMatchObjectiveSample>,
): ScannerMatchObjectiveSample {
	return {
		t: 100,
		time: 200,
		score: [50, 60],
		penalty: [null, null],
		control: null,
		...patch,
	};
}

async function boardAt(
	scanned: ScannerMatch,
	{ allyTeam = 0 as const, t = 100 }: { allyTeam?: 0 | 1; t?: number } = {},
) {
	const plan = await CoachPlan.planAt({ match: scanned, allyTeam, t });
	return plan!.tabs[0].board;
}

describe("CoachPlan.planAt", () => {
	test("returns null for a game of an unknown stage", async () => {
		expect(
			await CoachPlan.planAt({
				match: match({ stage: null }),
				allyTeam: 0,
				t: 100,
			}),
		).toBeNull();
	});

	test("puts the coached team's players in team A's slots with their names", async () => {
		const board = await boardAt(match(), { allyTeam: 1 });

		expect(
			board.slots.map((slot) =>
				slot ? { weaponId: slot.weaponId, label: slot.label } : null,
			),
		).toEqual([
			{ weaponId: 200, label: "Foe" },
			null,
			null,
			null,
			{ weaponId: 40, label: "Me" },
			{ weaponId: 10, label: "Mate" },
			null,
			null,
		]);
	});

	test.each([
		{ why: "a recent read", readAt: 95, expected: "dead" },
		{ why: "a stale read", readAt: 50, expected: "normal" },
		{ why: "a read after the moment", readAt: 101, expected: "normal" },
	])("marks a splatted player dead from $why", async ({ readAt, expected }) => {
		const board = await boardAt(
			match({
				playerStatus: {
					samples: [
						{
							t: readAt,
							time: null,
							special: [NONE, NONE],
							dead: [[false, true, false, false], NONE],
						},
					],
				},
			}),
		);

		expect(board.slots[1]?.status).toBe(expected);
	});

	test.each([
		{ why: "the coached team", allyTeam: 0 as const, expected: 0 },
		{ why: "the other team", allyTeam: 1 as const, expected: 1 },
	])(
		"gives every zone to the team in control, $why",
		async ({ allyTeam, expected }) => {
			const board = await boardAt(
				match({
					objective: {
						mode: "SZ",
						samples: [objectiveSample({ control: 0 })],
					},
				}),
				{ allyTeam },
			);

			expect(board.objective).toEqual({
				mode: "SZ",
				zones: { "0": expected, "1": expected },
			});
		},
	);

	test.each([
		{ why: "coached team pushing", allyTeam: 0 as const, expected: 0.75 },
		{ why: "other team pushing", allyTeam: 1 as const, expected: 0.25 },
	])(
		"places the tower along its track, $why",
		async ({ allyTeam, expected }) => {
			const board = await boardAt(
				match({
					mode: "TC",
					objective: {
						mode: "TC",
						samples: [objectiveSample({ position: 50 })],
					},
				}),
				{ allyTeam },
			);

			expect(board.objective).toEqual({
				mode: "TC",
				clearedCheckpoints: [],
				tower: expected,
				riders: [],
			});
		},
	);

	test("names the tab after the match timer", async () => {
		const plan = await CoachPlan.planAt({
			match: match({
				objective: { mode: "SZ", samples: [objectiveSample({ time: 215 })] },
			}),
			allyTeam: 0,
			t: 100,
		});

		expect(plan?.tabs[0].name).toBe("3:35");
	});
});
