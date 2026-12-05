import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { StageId } from "~/modules/in-game-lists/types";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SCANNER_FIXTURES_DIR = path.join(
	__dirname,
	"../../../app/features/scanner/tests/fixtures",
);

/** Hand-labeled frames of one game, the Undertow Spillway Splat Zones match kera played. */
const FRAMES = {
	intro: "map-start/splat-zones-undertow-spillway/frame.png",
	results: "scoreboard/private-battle-splat-zones-ko-kera-2/frame.png",
} as const;

export type FixtureFrame = keyof typeof FRAMES;

const RESULTS: {
	matchScores: [number, number];
	povIndex: number;
	stage: number;
	stageLabel: string;
	players: Array<{ name: string; ka: number; d: number; s: number }>;
} = JSON.parse(
	fs.readFileSync(
		path.join(
			SCANNER_FIXTURES_DIR,
			path.dirname(FRAMES.results),
			"expected.json",
		),
		"utf-8",
	),
).data;

const TEAM_SIZE = 4;
const POV = RESULTS.players[RESULTS.povIndex];

/**
 * What those frames show, read from the results frame's hand-corrected expected.json so a
 * corrected label reaches these tests too. Only what the scanner shows translated (mode, lobby,
 * weapon) is written out. kera is the point of view player and on the winning team.
 */
export const FIXTURE_GAME = {
	mode: "Splat Zones",
	stage: RESULTS.stageLabel,
	stageId: RESULTS.stage as StageId,
	lobby: "Private Battle",
	scores: RESULTS.matchScores,
	winners: RESULTS.players.slice(0, TEAM_SIZE).map((player) => player.name),
	losers: RESULTS.players.slice(TEAM_SIZE).map((player) => player.name),
	pov: { name: POV.name, weapon: "Squeezer", ka: POV.ka, d: POV.d, s: POV.s },
	/** what the scanner's match card shows of it */
	card: [
		"Game 1",
		"Splat Zones",
		RESULTS.stageLabel,
		"WIN",
		RESULTS.matchScores.join("–"),
		`${POV.ka}/${POV.d}/${POV.s}`,
	],
};

/**
 * A video of that game: its intro on screen 0:03–0:09, then its results screen and no gameplay.
 * Built by scripts/scanner/build-e2e-vod.sh. A game starts at its best intro read, which can come
 * a moment after the intro appears (a still sharpens over the first frames after a keyframe).
 */
export const FIXTURE_VOD = {
	name: "scanner-vod.webm",
	path: path.join(__dirname, "../../fixtures/scanner-vod.webm"),
	introSeconds: { from: 3, to: 9 },
	introTimestamp: /^0:0[3-8]$/,
} as const;

/** The frame's PNG on disk. */
export function fixtureFramePath(frame: FixtureFrame) {
	return path.join(SCANNER_FIXTURES_DIR, FRAMES[frame]);
}
