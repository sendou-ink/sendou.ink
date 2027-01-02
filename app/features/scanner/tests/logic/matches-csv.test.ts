/** Tests for the Matches export: one row per game, POV-first scores, packed rosters, blanks for unread values. */

import assert from "node:assert/strict";
import { matchesToCsv } from "../../core/csv/matches";
import type { ScannerMatch } from "../../core/scanner-match";
import { test } from "../node-test-compat";

const BASE: ScannerMatch = {
	startsAt: 3730,
	endsAt: 4000,
	playedAt: Temporal.Instant.from("2026-09-16T17:02:00Z").epochMilliseconds,
	lobby: "PRIVATE",
	mode: "TC",
	stage: 3,
	matchScores: [62, 100],
	replayCode: "RXYZ-1234-ABCD-5678",
	cast: false,
	objective: null,
	playerStatus: null,
	kills: null,
	teams: [
		{
			players: [
				{ name: "Kirby", weaponId: 1000, paint: 980, ka: 6, d: 5, s: 2 },
			],
		},
		{
			players: [
				{ name: "You", weaponId: 40, paint: 1204, ka: 9, d: 4, s: 3 },
				{ name: "Zed", weaponId: 30, paint: 1310, ka: 6, d: 2, s: 4 },
			],
		},
	],
	winner: 1,
	pov: { team: 1, index: 0 },
};

function built(match: ScannerMatch) {
	return { match, sources: [] };
}

function rows(csv: string): string[][] {
	return csv
		.trim()
		.split("\r\n")
		.map((line) => line.split(","));
}

test("one row per game with the POV side first", () => {
	const [header, row] = rows(
		matchesToCsv([built(BASE)], { label: "sws26-finals.mkv", originT: 0 }, [
			[
				{ kills: 3, start: 3900, end: 3925 },
				{ kills: 1, start: 3760, end: 3770 },
			],
		]),
	);
	assert.equal(header![0], "played_at");
	const cell = (name: string) => row![header!.indexOf(name)];
	assert.equal(cell("source"), "sws26-finals.mkv");
	assert.equal(cell("at"), "01:02:10");
	assert.equal(cell("t_seconds"), "3730");
	assert.equal(cell("lobby"), "Private Battle");
	assert.equal(cell("mode"), "Tower Control");
	assert.equal(cell("result"), "WIN");
	assert.equal(cell("score_for"), "100");
	assert.equal(cell("score_against"), "62");
	assert.equal(cell("weapon"), "Splattershot");
	assert.equal(cell("ka"), "9");
	assert.equal(cell("d"), "4");
	assert.equal(cell("s"), "3");
	assert.equal(cell("paint"), "1204");
	assert.equal(cell("clips"), "2");
	assert.equal(
		cell("clip_times"),
		"1 kill · 01:02:40–01:02:50; 3 kills · 01:05:00–01:05:25",
	);
	assert.equal(cell("cast"), "");
});

test("positions count from the session's origin", () => {
	const [header, row] = rows(
		matchesToCsv([built(BASE)], { label: "2026-09-16 19:02", originT: 3700 }, [
			[{ kills: 4, start: 3760, end: 3790 }],
		]),
	);
	assert.equal(row![header!.indexOf("at")], "00:00:30");
	assert.equal(row![header!.indexOf("t_seconds")], "30");
	assert.equal(
		row![header!.indexOf("clip_times")],
		"4 kills · 00:01:00–00:01:30",
	);
});

test("teammates exclude the POV row and enemies pack the other side", () => {
	const csv = matchesToCsv([built(BASE)], { label: "x", originT: 0 });
	assert.match(csv, /Zed · Aerospray MG · 6\/2\/4 · 1310p/);
	assert.match(csv, /Kirby · Carbon Roller · 6\/5\/2 · 980p/);
	assert.doesNotMatch(csv, /You · Splattershot · 9\/4\/3/);
});

test("unread values are blank cells, not question marks", () => {
	const [header, row] = rows(
		matchesToCsv(
			[
				built({
					...BASE,
					playedAt: null,
					mode: null,
					stage: null,
					matchScores: null,
					replayCode: null,
					winner: null,
					pov: null,
					teams: [{ players: [] }, { players: [] }],
				}),
			],
			{ label: "x", originT: 0 },
		),
	);
	for (const name of [
		"played_at",
		"mode",
		"stage",
		"result",
		"score_for",
		"weapon",
		"ka",
		"teammates",
		"replay_code",
		"clip_times",
	]) {
		assert.equal(row![header!.indexOf(name)], "", name);
	}
});

test("text cells a spreadsheet would run as a formula are neutralized", () => {
	const [header, row] = rows(
		matchesToCsv(
			[
				built({
					...BASE,
					teams: [
						{ players: [{ ...BASE.teams[0].players[0]!, name: "=1+1" }] },
						BASE.teams[1],
					],
				}),
			],
			{ label: "@SUM(A1)", originT: 0 },
		),
	);
	assert.equal(row![header!.indexOf("source")], "'@SUM(A1)");
	assert.match(row![header!.indexOf("enemies")]!, /^'=1\+1 · /);
});
