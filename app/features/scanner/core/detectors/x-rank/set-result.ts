/**
 * XSetResultDetector: the X Battle card after the deciding game — "2 - 3",
 * one VICTORY/DEFEAT tile per game in play order (three on the first row, two
 * on the second; four games two over two), and the X Power panel. The tiles pop in one by one, the
 * panel first shows the power before the set, then the signed change lands
 * in the splat and the power counts toward the new value for ~0.3s before
 * the card fades. A read only counts once the header agrees with a decided
 * set of tiles, and the timeline keeps the furthest-along read
 * (`xSetResultProgress`), its power settled from the power before the change
 * when an earlier read showed it (`xSetResultCarryOver`).
 */
import type { RankedModeShort } from "~/modules/in-game-lists/types";
import * as Decisions from "../../decisions";
import * as FieldScores from "../../field-scores";
import { type GlyphSet, scaleGlyphSet } from "../../glyphs";
import {
	cropRoi,
	frameGray,
	frameRgb,
	type Image,
	roiSignature,
} from "../../image";
import { all, type MatchSteps, runSync } from "../../match-steps";
import type { ScoreboardResources } from "../scoreboard/index";
import type { Detector, EventKind, EventOf, GateResult } from "../types";
import {
	CARD_DARK_MAX_MEAN,
	CARD_ICON_ROI,
	NUMBER_BIN_THRESHOLD,
	PANEL_DARK_MAX_MEAN,
	RESULT_CHANGE_BIN_THRESHOLD,
	RESULT_CHANGE_HEIGHT,
	RESULT_CHANGE_ROI,
	RESULT_DARK_PROBES,
	RESULT_HEADER_HEIGHT,
	RESULT_HEADER_ROI,
	RESULT_PANEL_PROBES,
	RESULT_POWER_HEIGHT,
	RESULT_POWER_ROI,
	RESULT_SIGNATURE_ROI,
	RESULT_TILE_LINE_MAX_GAP,
	RESULT_TILE_LINE_MIN_HEIGHT,
	RESULT_TILE_TEXT_MAX_GAP,
	RESULT_TILE_TEXT_MIN_WIDTH,
	RESULT_TILES_ROI,
} from "./rois";
import {
	allDark,
	brightFraction,
	minScore,
	type NumberRead,
	readModeIconSteps,
	readNumberSteps,
} from "./shared";

export const X_SET_RESULT_EVENT_TYPE = "XSetResult";

export const X_SET_RESULT_EVENT: EventKind<
	typeof X_SET_RESULT_EVENT_TYPE,
	XSetResultData
> = {
	type: X_SET_RESULT_EVENT_TYPE,
	progress: xSetResultProgress,
	carryOver: xSetResultCarryOver,
};

type XSetResultEvent = EventOf<typeof X_SET_RESULT_EVENT>;

type XSetGameResult = "WIN" | "LOSE";

export interface XSetResultData {
	mode: RankedModeShort | null;
	/** play order (row-major tiles), 3-5 entries; the "2 - 3" header is derived and only cross-checks them */
	results: XSetGameResult[];
	/** signed, e.g. -29.2; null while the splat hasn't appeared */
	powerChange: number | null;
	/** after the change */
	power: number | null;
}

const POWER_MIN_FRACTION = 0.05;
const POWER_MAX_FRACTION = 0.6;
/** Number reads below this are left null rather than guessed. */
const NUMBER_MIN_SCORE = 0.5;
const SET_WINS_NEEDED = 3;
const VICTORY_INK = 1;
const DEFEAT_INK = 2;
/** X Power has one decimal; float noise in differences stays under this. */
const POWER_EPSILON = 0.05;
/** Lower power reads are misreads (e.g. a dropped leading digit). */
const MIN_POWER = 1500;

/**
 * Timeline animation order of two reads of one card: positive when `b` is
 * further along — more tiles, then the change shown, then a power read at
 * all, then the power counted further toward its new value. A power further away than the whole change
 * can't lie on the same count, so it's a misread and orders nothing.
 */
function xSetResultProgress(a: XSetResultData, b: XSetResultData): number {
	if (a.results.length !== b.results.length) {
		return b.results.length - a.results.length;
	}
	const shown = (d: XSetResultData) => (d.powerChange === null ? 0 : 1);
	if (shown(a) !== shown(b)) return shown(b) - shown(a);
	const read = (d: XSetResultData) => (d.power === null ? 0 : 1);
	if (read(a) !== read(b)) return read(b) - read(a);
	if (a.power === null || b.power === null || b.powerChange === null) {
		return 0;
	}
	const delta = b.power - a.power;
	if (Math.abs(delta) > Math.abs(b.powerChange) + POWER_EPSILON) return 0;
	return Math.sign(delta * Math.sign(b.powerChange));
}

/**
 * The data a further-along read keeps when it replaces `kept` in the
 * timeline: once the change lands, the new X Power is the power before it
 * plus the change, so a read caught mid-count (or with its power unread)
 * settles to that sum. A read power off the count between the two is left
 * as read.
 */
function xSetResultCarryOver(
	before: XSetResultData,
	after: XSetResultData,
): XSetResultData {
	if (
		before.powerChange !== null ||
		before.power === null ||
		after.powerChange === null ||
		before.results.length !== after.results.length
	) {
		return after;
	}
	const settled = Math.round((before.power + after.powerChange) * 10) / 10;
	const onCount =
		after.power === null ||
		Math.abs(after.power - before.power) + Math.abs(settled - after.power) <=
			Math.abs(after.powerChange) + POWER_EPSILON;
	return onCount ? { ...after, power: settled } : after;
}

export function createXSetResultDetector(
	resources: ScoreboardResources,
): Detector<XSetResultEvent> {
	const sets = new Map<number, GlyphSet | null>();
	const digitGlyphs = (height: number) => {
		if (!sets.has(height)) {
			sets.set(
				height,
				resources.teamDigits
					? scaleGlyphSet(
							resources.teamDigits,
							height / resources.teamDigits.height,
						)
					: null,
			);
		}
		return sets.get(height) ?? null;
	};

	const gateRois = [
		...RESULT_DARK_PROBES,
		...RESULT_PANEL_PROBES,
		RESULT_TILES_ROI,
		RESULT_POWER_ROI,
	];

	function gate(frame: Image): GateResult {
		const gray = frameGray(frame);
		const rgb = frameRgb(frame);
		const dark =
			allDark(
				"x-rank/set-result:CARD_DARK_MAX_MEAN",
				gray,
				RESULT_DARK_PROBES,
				CARD_DARK_MAX_MEAN,
			) &&
			allDark(
				"x-rank/set-result:PANEL_DARK_MAX_MEAN",
				gray,
				RESULT_PANEL_PROBES,
				PANEL_DARK_MAX_MEAN,
			);
		const firstTile = tileResults(rgb).length > 0;
		const power = brightFraction(gray, RESULT_POWER_ROI, NUMBER_BIN_THRESHOLD);
		const checks = [
			dark,
			firstTile,
			Decisions.atLeast(
				"x-rank/set-result:POWER_MIN_FRACTION",
				power,
				POWER_MIN_FRACTION,
			) &&
				Decisions.atMost(
					"x-rank/set-result:POWER_MAX_FRACTION",
					power,
					POWER_MAX_FRACTION,
				),
		];
		const pass = checks.every(Boolean);
		return {
			pass,
			score: checks.filter(Boolean).length / checks.length,
			signature: pass
				? roiSignature(gray, RESULT_SIGNATURE_ROI, 10, 6)
				: undefined,
		};
	}

	function* parseSteps(
		frame: Image,
		t: number,
		_gate: GateResult | undefined,
		speculative: boolean,
	): MatchSteps<XSetResultEvent[]> {
		const headerSet = digitGlyphs(RESULT_HEADER_HEIGHT);
		const powerSet = digitGlyphs(RESULT_POWER_HEIGHT);
		const changeSet = digitGlyphs(RESULT_CHANGE_HEIGHT);
		if (!headerSet || !powerSet || !changeSet) return [];
		const gray = frameGray(frame);
		const rgb = frameRgb(frame);
		const [header, power, change, icon] = yield* all([
			readNumberSteps(
				gray,
				RESULT_HEADER_ROI,
				headerSet,
				NUMBER_BIN_THRESHOLD,
				speculative,
			),
			readNumberSteps(
				gray,
				RESULT_POWER_ROI,
				powerSet,
				NUMBER_BIN_THRESHOLD,
				speculative,
			),
			readNumberSteps(
				gray,
				RESULT_CHANGE_ROI,
				changeSet,
				RESULT_CHANGE_BIN_THRESHOLD,
				speculative,
				"sign",
			),
			readModeIconSteps(rgb, CARD_ICON_ROI, resources.modeIcons),
		]);

		const results = tileResults(rgb);
		const headerScore = minScore(header.digitScores);
		const headerMatch = /^(\d)-(\d)$/.exec(header.text);
		const wins = results.filter((r) => r === "WIN").length;
		const losses = results.length - wins;
		const decided =
			headerMatch !== null &&
			Number(headerMatch[1]) === wins &&
			Number(headerMatch[2]) === losses &&
			Math.max(wins, losses) === SET_WINS_NEEDED;

		return [
			{
				type: X_SET_RESULT_EVENT_TYPE,
				t,
				// a header and tiles not describing one decided set (tiles still popping in) score nothing, so the timeline drops the read
				scores: FieldScores.of({ results: decided ? headerScore : null }),
				data: {
					mode: icon.mode,
					results,
					powerChange: parsedNumber(change, /^[+-]\d{1,3}\.\d$/),
					power: plausiblePower(parsedNumber(power, /^\d{1,4}\.\d$/)),
				},
				debug: {
					headerReading: header.text,
					headerScore,
					powerReading: power.text,
					powerScore: minScore(power.digitScores),
					changeReading: change.text,
					changeScore: minScore(change.digitScores),
					modeScore: icon.score,
				},
			},
		];
	}

	return {
		id: "x-set-result",
		gateRois,
		gate,
		parse: (frame, t, gateResult) =>
			runSync(parseSteps(frame, t, gateResult, false)),
		parseSteps,
	};
}

/** The tiles' results in play order: rows top to bottom, each a band of tile-colored text, tiles left to right. */
function tileResults(rgb: Image): XSetGameResult[] {
	const crop = cropRoi(rgb, RESULT_TILES_ROI);
	const { rows, cols } = crop;
	const data = crop.data;
	const ink = new Uint8Array(rows * cols);
	const rowInk = new Array<number>(rows).fill(0);
	for (let y = 0; y < rows; y++) {
		for (let x = 0; x < cols; x++) {
			const i = (y * cols + x) * 3;
			const r = data[i]!;
			const g = data[i + 1]!;
			const b = data[i + 2]!;
			const kind = isVictoryYellow(r, g, b)
				? VICTORY_INK
				: isDefeatPurple(r, g, b)
					? DEFEAT_INK
					: 0;
			ink[y * cols + x] = kind;
			if (kind !== 0) rowInk[y]!++;
		}
	}

	return runsOf(rowInk, RESULT_TILE_LINE_MAX_GAP)
		.filter(([y0, y1]) =>
			Decisions.atLeast(
				"x-rank/set-result:RESULT_TILE_LINE_MIN_HEIGHT",
				y1 - y0,
				RESULT_TILE_LINE_MIN_HEIGHT,
			),
		)
		.flatMap(([y0, y1]) => {
			const victory = new Array<number>(cols).fill(0);
			const defeat = new Array<number>(cols).fill(0);
			for (let y = y0; y < y1; y++) {
				for (let x = 0; x < cols; x++) {
					const kind = ink[y * cols + x];
					if (kind === VICTORY_INK) victory[x]!++;
					else if (kind === DEFEAT_INK) defeat[x]!++;
				}
			}
			const columnInk = victory.map((v, x) => v + defeat[x]!);
			return runsOf(columnInk, RESULT_TILE_TEXT_MAX_GAP)
				.filter(([x0, x1]) =>
					Decisions.atLeast(
						"x-rank/set-result:RESULT_TILE_TEXT_MIN_WIDTH",
						x1 - x0,
						RESULT_TILE_TEXT_MIN_WIDTH,
					),
				)
				.map(([x0, x1]): XSetGameResult => {
					const sum = (counts: number[]) =>
						counts.slice(x0, x1).reduce((a, b) => a + b, 0);
					return sum(victory) > sum(defeat) ? "WIN" : "LOSE";
				});
		});
}

/** [start, end) runs of nonzero `counts`, bridging gaps up to `maxGap`. */
function runsOf(counts: readonly number[], maxGap: number): [number, number][] {
	const runs: [number, number][] = [];
	for (let i = 0; i < counts.length; i++) {
		if (counts[i] === 0) continue;
		const last = runs.at(-1);
		if (last && i - last[1] < maxGap) last[1] = i + 1;
		else runs.push([i, i + 1]);
	}
	return runs;
}

function isVictoryYellow(r: number, g: number, b: number): boolean {
	return r >= 170 && g >= 170 && b <= 110;
}

function isDefeatPurple(r: number, g: number, b: number): boolean {
	return b >= 170 && b - g >= 60 && r < 170;
}

function plausiblePower(power: number | null): number | null {
	return power !== null && power >= MIN_POWER ? power : null;
}

function parsedNumber(read: NumberRead, pattern: RegExp): number | null {
	if (
		Decisions.below(
			"x-rank/set-result:NUMBER_MIN_SCORE",
			minScore(read.digitScores),
			NUMBER_MIN_SCORE,
		) ||
		!pattern.test(read.text)
	) {
		return null;
	}
	return Number(read.text);
}
