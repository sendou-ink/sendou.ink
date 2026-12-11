// twin-of: ScreenshotPage.tsx@700d7e525181
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	onSettled,
	Show,
} from "solid-js";
import { Dropzone, DropzoneAction } from "~/components/Dropzone";
import { SendouButton } from "~/components/elements/Button";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { useSearchParam } from "~/modules/search-params/hooks";
import { downloadCsv } from "~/utils/download";
import { formatMinutesSeconds } from "~/utils/duration";
import { mainWeaponImageUrl } from "~/utils/urls";
import { CANONICAL_HEIGHT, CANONICAL_WIDTH, type Roi } from "../core/canonical";
import { eventsToCsv } from "../core/csv/events";
import { DEATH_EVENT_TYPE } from "../core/detectors/death/index";
import * as death from "../core/detectors/death/rois";
import { JUDD_FLAG_EVENT_TYPE } from "../core/detectors/judd/index";
import * as judd from "../core/detectors/judd/rois";
import { KILL_EVENT_TYPE } from "../core/detectors/kill/index";
import * as kill from "../core/detectors/kill/rois";
import { MAP_START_EVENT_TYPE } from "../core/detectors/map-start/index";
import * as mapStart from "../core/detectors/map-start/rois";
import { MINIMAP_EVENT_TYPE } from "../core/detectors/minimap/index";
import * as minimap from "../core/detectors/minimap/rois";
import { OBJECTIVE_EVENT_TYPE } from "../core/detectors/objective/index";
import {
	PLAYER_STATUS_EVENT_TYPE,
	statusFlagsOf,
} from "../core/detectors/objective/player-status";
import * as objective from "../core/detectors/objective/rois";
import { STRIP_WEAPONS_EVENT_TYPE } from "../core/detectors/objective/strip-weapons";
import { QUICK_SCOREBOARD_BATTLE_LOG_EVENT_TYPE } from "../core/detectors/quick-scoreboard-battle-log/index";
import {
	RECTIFY as QUICK_RECTIFY,
	ROIS as quick,
} from "../core/detectors/quick-scoreboard-battle-log/rois";
import type { ScoreboardRowDebug } from "../core/detectors/scoreboard/index";
import * as sb from "../core/detectors/scoreboard/rois";
import type { BattleLogRois } from "../core/detectors/scoreboard-battle-log/detector";
import { SCOREBOARD_BATTLE_LOG_EVENT_TYPE } from "../core/detectors/scoreboard-battle-log/index";
import { ROIS as bl } from "../core/detectors/scoreboard-battle-log/rois";
import { SCOREBOARD_BATTLE_LOG_REPLAY_EVENT_TYPE } from "../core/detectors/scoreboard-battle-log-replay/index";
import * as replay from "../core/detectors/scoreboard-battle-log-replay/rois";
import { SCOREBOARD_OWN_EVENT_TYPE } from "../core/detectors/scoreboard-own/index";
import * as own from "../core/detectors/scoreboard-own/rois";
import { X_RANK_POSITION_EVENT_TYPE } from "../core/detectors/x-rank/position";
import * as xRank from "../core/detectors/x-rank/rois";
import { X_SET_COUNT_EVENT_TYPE } from "../core/detectors/x-rank/set-count";
import { X_SET_RESULT_EVENT_TYPE } from "../core/detectors/x-rank/set-result";
import {
	type DetectedEvent,
	type EventOfType,
	type EventType,
	isComplete,
	isScoreboardEvent,
} from "../core/events";
import * as FieldScores from "../core/field-scores";
import {
	lobbyLabel,
	mainWeaponLabel,
	modeLabel,
	stageLabel,
	weaponLabel,
	xRankPositionLabel,
	xSetCountLabel,
	xSetResultLabel,
} from "../core/labels";
import {
	homographyFromQuad,
	invertHomography,
	projectedBounds,
	projectRoi,
} from "../core/rectify";
import { scannerSearchParams } from "../scanner-search-params";
import { claimInspectFrame } from "../store/inspect";
import { AnalyzerClient } from "../worker/client";
import type { WorkerResponse } from "../worker/protocol";
import { downloadExpectedJson } from "./fixture-export";
import { drawNormalizedCanvas } from "./normalized-canvas";
import styles from "./ScreenshotPage.module.css";
import { SessionHeader } from "./SessionHeader";

type Result = Extract<WorkerResponse, { kind: "result" }>;

/** Maps the quick battle log's rectified ROIs back onto the raw frame this page draws. */
const QUICK_TO_RAW = invertHomography(homographyFromQuad(QUICK_RECTIFY));
const onRawFrame = (roi: Roi) => projectedBounds(QUICK_TO_RAW, roi);

/** Draw a ROI crop from the normalized frame, scaled up. */
function RoiCrop(props: {
	frame: HTMLCanvasElement;
	roi: Roi;
	scale?: number;
}) {
	let canvas!: HTMLCanvasElement;
	createEffect(
		() => ({
			frame: props.frame,
			x: props.roi.x,
			y: props.roi.y,
			w: props.roi.w,
			h: props.roi.h,
			scale: props.scale ?? 1.5,
		}),
		({ frame, x, y, w, h, scale }) => {
			canvas.width = Math.round(w * scale);
			canvas.height = Math.round(h * scale);
			const ctx = canvas.getContext("2d")!;
			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(frame, x, y, w, h, 0, 0, canvas.width, canvas.height);
		},
	);
	return <canvas ref={canvas} />;
}

function Stat(props: { label: string; raw?: unknown; children: JSX.Element }) {
	return (
		<span class={styles.stat}>
			<span class={styles.statLabel}>{props.label}</span>
			<span class={styles.statValue}>{props.children}</span>
			{R.isNonNullish(props.raw) && props.raw !== "" ? (
				<span class={styles.statRaw}>raw: {String(props.raw)}</span>
			) : null}
		</span>
	);
}

function LabeledCrop(props: {
	label: string;
	frame: HTMLCanvasElement;
	roi: Roi;
	scale?: number;
}) {
	return (
		<figure>
			<RoiCrop frame={props.frame} roi={props.roi} scale={props.scale} />
			<figcaption>{props.label}</figcaption>
		</figure>
	);
}

/** One pill per player slot, both sides; a lit pill is a slot the flag was read on. */
function StatusSlots(props: {
	flags: ReturnType<typeof statusFlagsOf>["special"];
	tone: "special" | "dead";
}) {
	return (
		<span class={styles.statusSlots}>
			<For each={props.flags} keyed={false}>
				{(side) => (
					<span class={styles.statusSide}>
						<For each={side()} keyed={false}>
							{(on, slot) => (
								<span
									class={[
										styles.statusSlot,
										{
											[styles.dead]: on() && props.tone === "dead",
											[styles.special]: on() && props.tone === "special",
										},
									]}
								>
									{slot + 1}
								</span>
							)}
						</For>
					</span>
				)}
			</For>
		</span>
	);
}

/** Per-row parse ROIs, in the same order as the event's players array. */
interface RowRois {
	weapon: Roi;
	name: Roi;
	paint: Roi;
	stats: [Roi, Roi, Roi];
}

function scoreboardRows(): RowRois[] {
	return sb.ROW_CENTERS.map((cy) => ({
		weapon: sb.weaponRoi(cy),
		name: sb.nameRoi(cy),
		paint: sb.paintRoi(cy),
		stats: [sb.statRoi(cy, 0), sb.statRoi(cy, 1), sb.statRoi(cy, 2)],
	}));
}

/** winnerSide comes from the event debug: players are ordered winners-first. */
/** Both stacked battle log layouts; `toRaw` maps a rectified ROI onto the raw frame for the crops. */
function battleLogRows(
	rois: BattleLogRois,
	winnerSide: string,
	toRaw: (roi: Roi) => Roi = (roi) => roi,
): RowRois[] {
	const panels =
		winnerSide === "bottom" ? [rois.PANEL_DYS[1], 0] : [0, rois.PANEL_DYS[1]];
	return panels.flatMap((dy) =>
		rois.ROW_CENTERS.map((base) => {
			const cy = base + dy;
			return {
				weapon: toRaw(rois.weaponRoi(cy)),
				name: toRaw(rois.nameRoi(cy)),
				paint: toRaw(rois.paintRoi(cy)),
				stats: [
					toRaw(rois.statRoi(cy, 0)),
					toRaw(rois.statRoi(cy, 1)),
					toRaw(rois.statRoi(cy, 2)),
				] as [Roi, Roi, Roi],
			};
		}),
	);
}

/** winnerSide comes from the event debug: players are ordered winners-first. */
function replayRows(winnerSide: string): RowRois[] {
	const panels =
		winnerSide === "right" ? [replay.PANEL_DX, 0] : [0, replay.PANEL_DX];
	return panels.flatMap((dx) =>
		replay.ROW_CENTERS.map((cy) => ({
			weapon: replay.weaponRoi(cy, dx),
			name: replay.nameRoi(cy, dx),
			paint: replay.paintRoi(cy, dx),
			stats: [
				replay.statRoi(cy, dx, 0),
				replay.statRoi(cy, dx, 1),
				replay.statRoi(cy, dx, 2),
			] as [Roi, Roi, Roi],
		})),
	);
}

/** Same marker language as the objective status pills: ✗ dead, ★ special. */
function playerFlags(p: { dead: boolean; specialReady: boolean }) {
	return `${p.dead ? " ✗" : ""}${p.specialReady ? " ★" : ""}`;
}

function formatTimer(time: number | null) {
	return time === null ? "?:??" : formatMinutesSeconds(time);
}

/** One-line recap of what a fired detector read, for the gate list. */
function gateSummary(result: Result): string | null {
	const event = result.events[0];
	if (!event) return null;
	const confidence = scoreSummary(event);
	switch (event.type) {
		case DEATH_EVENT_TYPE: {
			const { data } = event;
			return `${confidence} · splatted by ${weaponLabel(data.weaponType, data.weaponId) ?? "?"} (${data.name ?? "?"})`;
		}
		case MAP_START_EVENT_TYPE: {
			const { data } = event;
			return `${confidence} · ${modeLabel(data.mode) ?? "?"} · ${stageLabel(data.stage) ?? "?"}`;
		}
		case SCOREBOARD_OWN_EVENT_TYPE: {
			const { data } = event;
			return `${confidence} · ${[lobbyLabel(data.lobby), modeLabel(data.mode), stageLabel(data.stage)].map((v) => v ?? "?").join(" · ")} · ${mainWeaponLabel(data.weaponId) ?? "?"}`;
		}
		case MINIMAP_EVENT_TYPE: {
			const { data } = event;
			const players = data.teammates
				.map((p) => `${p.name ?? "?"}${playerFlags(p)}`)
				.join(", ");
			return `${confidence} · ${data.stage ?? "?"} · ${players}`;
		}
		case OBJECTIVE_EVENT_TYPE: {
			const { data } = event;
			return `${confidence} · ${formatTimer(data.time)} · score ${data.score[0] ?? "?"}–${data.score[1] ?? "?"}`;
		}
		case X_SET_COUNT_EVENT_TYPE: {
			const { data } = event;
			return `${confidence} · ${modeLabel(data.mode) ?? "?"} · set ${xSetCountLabel(data)}`;
		}
		case X_SET_RESULT_EVENT_TYPE: {
			const { data } = event;
			return `${confidence} · ${modeLabel(data.mode) ?? "?"} · ${xSetResultLabel(data)}`;
		}
		case X_RANK_POSITION_EVENT_TYPE: {
			const { data } = event;
			return `${confidence} · ${modeLabel(data.mode) ?? "?"} · ${xRankPositionLabel(data)}`;
		}
		case KILL_EVENT_TYPE: {
			const { data } = event;
			return `${confidence} · ${formatTimer(data.time)} · splatted ${data.names.map((name) => name ?? "?").join(", ")}`;
		}
		case JUDD_FLAG_EVENT_TYPE: {
			const { data } = event;
			const winner = data.winnerInk
				? `rgb(${data.winnerInk.r}, ${data.winnerInk.g}, ${data.winnerInk.b})`
				: "?";
			return `${confidence} · ${data.inks.length === 1 ? "knockout" : "time up"} · winner ${winner}`;
		}
		case PLAYER_STATUS_EVENT_TYPE:
		case STRIP_WEAPONS_EVENT_TYPE:
			return confidence;
		default: {
			const { data } = event;
			return `${confidence} · scores ${JSON.stringify(data.matchScores)} · ${[lobbyLabel(data.lobby), modeLabel(data.mode), stageLabel(data.stage)].map((v) => v ?? "?").join(" · ")}`;
		}
	}
}

/** Mean field score, and the weakest field of a read its kind does not count complete. */
function scoreSummary(event: DetectedEvent): string {
	const mean = `${(FieldScores.mean(event.scores) * 100).toFixed(1)}% mean`;
	if (isComplete(event)) return `${mean} · complete`;
	const weakest = Object.entries(event.scores).toSorted(
		([, a], [, b]) => a - b,
	)[0];
	return weakest
		? `${mean} · weakest ${weakest[0]} ${(weakest[1] * 100).toFixed(1)}%`
		: mean;
}

function drawOverlay(ctx: CanvasRenderingContext2D, detector: string) {
	const rect = (roi: Roi, color: string) => {
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		ctx.strokeRect(roi.x, roi.y, roi.w, roi.h);
	};
	// the quick battle log's ROIs live in the rectified frame: draw them where
	// they land on the raw one
	const quad = (roi: Roi, color: string) => {
		const corners = projectRoi(QUICK_TO_RAW, roi);
		ctx.strokeStyle = color;
		ctx.lineWidth = 2;
		ctx.beginPath();
		for (const [i, [x, y]] of corners.entries()) {
			if (i === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.closePath();
		ctx.stroke();
	};
	const battleLog = (rois: BattleLogRois, draw: typeof rect) => {
		for (const [panel, dy] of rois.PANEL_DYS.entries()) {
			for (const base of rois.ROW_CENTERS) {
				const cy = base + dy;
				draw(rois.weaponRoi(cy), "#f87171");
				draw(rois.nameRoi(cy), "#4ade80");
				draw(rois.paintRoi(cy), "#60a5fa");
				for (const i of [0, 1, 2] as const)
					draw(rois.statRoi(cy, i), "#e879f9");
				draw(rois.gateDarkProbe(cy), "#facc15");
			}
			draw(rois.teamScoreRoi(panel as 0 | 1), "#60a5fa");
			draw(rois.resultTagRoi(panel as 0 | 1), "#fb923c");
		}
		for (const roi of rois.MATCH_SCORE_ROIS) draw(roi, "#60a5fa");
		for (const roi of rois.GATE_COLOR_PROBES) draw(roi, "#facc15");
		draw(rois.HEADER_TOP_BAND, "#34d399");
		draw(rois.HEADER_BOTTOM_BAND, "#34d399");
	};
	if (detector === "death") {
		rect(death.SPLAT_LINE1_ROI, "#34d399");
		rect(death.WEAPON_LINE_ROI, "#f87171");
		for (let row = 0; row < death.ABILITY_ROWS; row++) {
			rect(death.abilityMainRoi(row), "#60a5fa");
			for (const slot of [0, 1, 2])
				rect(death.abilitySubRoi(row, slot), "#e879f9");
		}
		rect(death.TAG_NAME_OUTER, "#4ade80");
		for (const roi of [
			...death.GATE_BURST_PROBES,
			...death.GATE_PANEL_PROBES,
		]) {
			rect(roi, "#facc15");
		}
		return;
	}
	if (detector === "objective") {
		rect(objective.TIMER_DIGIT_ROI, "#34d399");
		for (const side of [0, 1] as const) {
			rect(objective.SCORE_ROIS[side], "#f87171");
			rect(objective.PENALTY_ROIS[side], "#fb923c");
			rect(objective.PLATE_PROBE_ROIS[side], "#facc15");
		}
		rect(objective.STATUS_BAND, "#60a5fa");
		return;
	}
	if (detector === "kill") {
		for (let row = 0; row < kill.MAX_ROWS; row++) {
			rect(kill.textRoi(row), "#34d399");
			rect(kill.skullRoi(row), "#60a5fa");
			for (const roi of kill.darkProbes(row)) rect(roi, "#facc15");
		}
		rect(objective.TIMER_DIGIT_ROI, "#f87171");
		return;
	}
	if (detector === "x-set-count") {
		rect(xRank.CARD_ICON_ROI, "#34d399");
		rect(xRank.COUNT_WINS_DIGIT_ROI, "#f87171");
		rect(xRank.COUNT_LOSSES_DIGIT_ROI, "#f87171");
		rect(xRank.COUNT_LABEL_BAND, "#e879f9");
		for (const x of xRank.COUNT_WIN_SLOT_CENTERS_X) {
			const half = xRank.COUNT_WIN_SLOT_HALF;
			rect(
				{
					x: x - half,
					y: xRank.COUNT_WIN_SLOT_Y - half,
					w: 2 * half,
					h: 2 * half,
				},
				"#60a5fa",
			);
		}
		for (const x of xRank.COUNT_LOSS_SLOT_CENTERS_X) {
			const half = xRank.COUNT_LOSS_SLOT_HALF;
			rect(
				{
					x: x - half,
					y: xRank.COUNT_LOSS_SLOT_Y - half,
					w: 2 * half,
					h: 2 * half,
				},
				"#60a5fa",
			);
		}
		for (const roi of xRank.COUNT_DARK_PROBES) rect(roi, "#facc15");
		return;
	}
	if (detector === "x-set-result") {
		rect(xRank.CARD_ICON_ROI, "#34d399");
		rect(xRank.RESULT_HEADER_ROI, "#f87171");
		rect(xRank.RESULT_TILES_ROI, "#60a5fa");
		rect(xRank.RESULT_POWER_ROI, "#f87171");
		rect(xRank.RESULT_CHANGE_ROI, "#e879f9");
		for (const roi of [
			...xRank.RESULT_DARK_PROBES,
			...xRank.RESULT_PANEL_PROBES,
		]) {
			rect(roi, "#facc15");
		}
		return;
	}
	if (detector === "x-rank-position") {
		rect(xRank.POSITION_ICON_ROI, "#34d399");
		rect(xRank.POSITION_LABEL_ROI, "#e879f9");
		rect(xRank.POSITION_NUMBER_ROI, "#f87171");
		rect(xRank.POSITION_ARROW_ROI, "#60a5fa");
		for (const roi of xRank.POSITION_DARK_PROBES) rect(roi, "#facc15");
		return;
	}
	if (detector === "judd") {
		rect(
			{
				x: judd.BAND_FIRST_COLUMN,
				y: judd.BAND_TOP_MIN_Y,
				w: judd.BAND_LAST_COLUMN - judd.BAND_FIRST_COLUMN,
				h: judd.BAND_TOP_MAX_Y - judd.BAND_TOP_MIN_Y,
			},
			"#facc15",
		);
		rect(
			{
				x: judd.BAND_FIRST_COLUMN,
				y: judd.BAND_CORE_TOP,
				w: judd.BAND_LAST_COLUMN - judd.BAND_FIRST_COLUMN,
				h: judd.BAND_CORE_BOTTOM - judd.BAND_CORE_TOP,
			},
			"#34d399",
		);
		return;
	}
	if (detector === "map-start") {
		rect(mapStart.MODE_LABEL_ROI, "#34d399");
		rect(mapStart.MODE_BLOCK_ROI, "#f87171");
		rect(mapStart.STAGE_ROI, "#60a5fa");
		rect(mapStart.GATE_INK_BAND, "#e879f9");
		for (const roi of mapStart.GATE_DARK_PROBES) rect(roi, "#facc15");
		return;
	}
	if (detector === "scoreboard-own") {
		rect(own.WEAPON_TITLE_BAND, "#f87171");
		for (let row = 0; row < own.GEAR_ROWS; row++) {
			rect(own.gearMainRoi(row), "#60a5fa");
			for (const slot of [0, 1, 2]) rect(own.gearSubRoi(row, slot), "#e879f9");
			rect(own.gateStripProbe(row), "#facc15");
		}
		for (const roi of [
			...own.GATE_PANEL_PROBES,
			...own.GATE_TITLE_TEXT_PROBES,
		]) {
			rect(roi, "#facc15");
		}
		rect(sb.HEADER_LOBBY_BAND, "#34d399");
		rect(sb.HEADER_LINE_BAND, "#34d399");
		return;
	}
	if (detector === "minimap") {
		for (const card of minimap.CARD_LAYOUTS) {
			rect(card.name, "#4ade80");
			rect(card.weapon, "#f87171");
			rect(card.subTile, "#22d3ee");
			for (const [cx, cy] of card.badges)
				rect(minimap.badgeRoi(cx, cy), "#60a5fa");
			rect(minimap.crossArmsBox(card.cross), "#e879f9");
		}
		for (const cy of minimap.ENEMY_ROW_CYS) {
			rect(minimap.enemyWeaponRoi(cy), "#f87171");
			rect(minimap.enemySubTileRoi(cy), "#22d3ee");
			for (const cx of minimap.ENEMY_BADGE_XS)
				rect(minimap.badgeRoi(cx, cy), "#60a5fa");
			rect(minimap.crossArmsBox(minimap.enemyCrossArms(cy)), "#e879f9");
		}
		for (const roi of [
			...minimap.GATE_CLOSE_X_BRIGHT,
			minimap.GATE_SPAWN_BRIGHT,
			...minimap.GATE_CLOSE_DARK_PROBES,
			...minimap.GATE_CLOSE_X_DARK,
			...minimap.GATE_SPAWN_DARK_PROBES,
		]) {
			rect(roi, "#facc15");
		}
		return;
	}
	if (detector === "scoreboard-battle-log") {
		battleLog(bl, rect);
		return;
	}
	if (detector === "quick-scoreboard-battle-log") {
		battleLog(quick, quad);
		return;
	}
	if (detector === "scoreboard-battle-log-replay") {
		for (const dx of replay.PANEL_XS) {
			for (const cy of replay.ROW_CENTERS) {
				rect(replay.weaponRoi(cy, dx), "#f87171");
				rect(replay.nameRoi(cy, dx), "#4ade80");
				rect(replay.paintRoi(cy, dx), "#60a5fa");
				for (const i of [0, 1, 2] as const)
					rect(replay.statRoi(cy, dx, i), "#e879f9");
				rect(replay.gateFlatProbe(cy, dx), "#facc15");
			}
			rect(replay.teamScoreRoi(dx), "#60a5fa");
			rect(replay.resultTagRoi(dx), "#fb923c");
		}
		for (const roi of replay.MATCH_SCORE_ROIS) rect(roi, "#60a5fa");
		for (const roi of replay.GATE_GAP_PROBES) rect(roi, "#facc15");
		rect(replay.HEADER_TOP_BAND, "#34d399");
		rect(replay.HEADER_BOTTOM_BAND, "#34d399");
		rect(replay.REPLAY_CODE_ROI, "#34d399");
		return;
	}
	for (const cy of sb.ROW_CENTERS) {
		rect(sb.weaponRoi(cy), "#f87171");
		rect(sb.nameRoi(cy), "#4ade80");
		rect(sb.paintRoi(cy), "#60a5fa");
		for (const i of [0, 1, 2] as const) rect(sb.statRoi(cy, i), "#e879f9");
		rect(sb.gateDarkProbe(cy), "#facc15");
	}
	for (const roi of sb.TEAM_SCORE_ROIS) rect(roi, "#60a5fa");
	for (const roi of sb.MATCH_SCORE_ROIS) rect(roi, "#fb923c");
	for (const roi of sb.GATE_PANEL_PROBES) rect(roi, "#facc15");
	rect(sb.HEADER_LOBBY_BAND, "#34d399");
	rect(sb.HEADER_LINE_BAND, "#34d399");
}

export function ScreenshotPage() {
	let display!: HTMLCanvasElement;
	let client: AnalyzerClient | null = null;
	let onResult: (r: Result) => void = () => {};
	let onDone: () => void = () => {};
	let isBusy = false;

	const [frame, setFrame] = createSignal<HTMLCanvasElement | null>(null);
	const [results, setResults] = createSignal<Record<string, Result>>({});
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	onSettled(() => {
		const analyzer = new AnalyzerClient(
			(r) => onResult(r),
			(message) => {
				setError(message);
				setBusy(false);
			},
			() => onDone(),
			// one-shot analyses: re-running the same screenshot must always parse
			{ suppressSteadyFrames: false },
		);
		client = analyzer;
		return () => analyzer.dispose();
	});

	// the detector whose inspector/overlay is shown: the one that fired
	const active = createMemo(() =>
		Object.values(results()).find((r) => r.events.length > 0),
	);
	const activeDetector = createMemo(() => active()?.detector ?? "scoreboard");

	createEffect(
		() => ({ shownFrame: frame(), detector: activeDetector() }),
		({ shownFrame, detector }) => {
			if (!shownFrame) return;
			display.width = CANONICAL_WIDTH;
			display.height = CANONICAL_HEIGHT;
			const ctx = display.getContext("2d")!;
			ctx.drawImage(shownFrame, 0, 0);
			drawOverlay(ctx, detector);
		},
	);

	const analyze = async (file: File | Blob) => {
		// one file at a time: in-flight worker results would land in the next
		// file's state through the shared result handler otherwise
		if (isBusy) return;
		isBusy = true;
		setError(null);
		setBusy(true);
		setResults({});
		try {
			const bitmap = await createImageBitmap(file);

			// normalized frame for local crop display, same as the pipeline does
			setFrame(drawNormalizedCanvas(bitmap, bitmap.width, bitmap.height));

			onResult = (r) => {
				setResults((prev) => ({ ...prev, [r.detector]: r }));
			};
			onDone = () => {
				isBusy = false;
				setBusy(false);
			};
			const analyzer = client!;
			await analyzer.whenReady();
			if (!analyzer.analyze(bitmap, 0)) {
				isBusy = false;
				setBusy(false);
			}
		} catch (e) {
			setError(String(e));
			isBusy = false;
			setBusy(false);
		}
	};

	// frame handed off from an Inspect click in another browser tab; the
	// handoff write races this tab's load, so the claim polls briefly
	const [inspectKey, setInspectKey] = useSearchParam(
		scannerSearchParams,
		"inspect",
	);
	createEffect(inspectKey, (key) => {
		if (!key) return;
		setInspectKey(null);
		claimInspectFrame(key).then(
			(claimedFrame) => {
				if (claimedFrame) void analyze(claimedFrame);
				else
					setError(
						"Inspected frame did not arrive — go back to the other tab and press Inspect again",
					);
			},
			(e) => setError(String(e)),
		);
	});

	const event = () => active()?.events[0];
	const rows = () => (event()?.debug?.rows ?? []) as ScoreboardRowDebug[];
	const isQuickScoreboardBattleLog = () =>
		activeDetector() === "quick-scoreboard-battle-log";
	const winnerSide = () => String(event()?.debug?.winnerSide ?? "left");
	const rowRois = createMemo(() =>
		activeDetector() === "scoreboard-battle-log-replay"
			? replayRows(winnerSide())
			: activeDetector() === "scoreboard-battle-log"
				? battleLogRows(bl, winnerSide())
				: isQuickScoreboardBattleLog()
					? battleLogRows(quick, winnerSide(), onRawFrame)
					: scoreboardRows(),
	);
	/** The fired event when a frame is shown and it is of `types`. */
	const shownEvent = <T extends EventType>(...types: T[]) => {
		const current = event();
		return frame() && current && types.includes(current.type as T)
			? (current as EventOfType<T>)
			: null;
	};
	const scoreboardEvent = () => {
		const current = event();
		return frame() && current && isScoreboardEvent(current) ? current : null;
	};

	return (
		<div>
			<SessionHeader>
				<Dropzone
					accept="image/png,image/webp,image/jpeg"
					onFile={(file) => void analyze(file)}
				>
					Drop a frame (PNG/WebP/JPEG) here, or{" "}
					<DropzoneAction>pick a file</DropzoneAction>
					{busy() ? " — analyzing…" : null}
				</Dropzone>
			</SessionHeader>
			{error() ? <p class="text-error">{error()}</p> : null}

			<div class={styles.frame} style={{ display: frame() ? "block" : "none" }}>
				<canvas ref={display} />
			</div>

			{frame() && !busy() ? (
				<div class={styles.downloads}>
					<SendouButton
						variant="outlined"
						size="small"
						onClick={() => downloadExpectedJson(event() ?? null)}
					>
						Download expected.json
					</SendouButton>
					<SendouButton
						variant="outlined"
						size="small"
						isDisabled={!event()}
						onClick={() =>
							downloadCsv(
								"screenshot-events.csv",
								eventsToCsv(Object.values(results()).flatMap((r) => r.events)),
							)
						}
					>
						Download CSV
					</SendouButton>
				</div>
			) : null}

			{Object.keys(results()).length > 0 ? (
				<div class={styles.gateList}>
					<For each={Object.values(results())} keyed={(r) => r.detector}>
						{(result) => (
							<div
								class={[styles.gateRow, { [styles.fired]: result().gate.pass }]}
							>
								<span class={styles.gateBadge}>
									{result().gate.pass ? "fired" : "no fire"}
								</span>
								<span class={styles.gateName}>{result().detector}</span>
								<span class={styles.gateScore}>
									{result().gate.score.toFixed(3)}
								</span>
								<span class={styles.gateNote}>{gateSummary(result())}</span>
							</div>
						)}
					</For>
				</div>
			) : null}

			<Show when={shownEvent(SCOREBOARD_BATTLE_LOG_REPLAY_EVENT_TYPE)}>
				{(replayEvent) => (
					<div class={styles.detail}>
						<div class={styles.detailStats}>
							<Stat label="timestamp">
								{replayEvent().data.timestamp ?? "?"}
							</Stat>
							<Stat label="code" raw={replayEvent().debug?.codeRaw}>
								{replayEvent().data.replayCode ?? "?"}
							</Stat>
							<Stat label="match scores">
								{JSON.stringify(replayEvent().data.matchScores)}
							</Stat>
							<Stat label="winner panel">{winnerSide()}</Stat>
						</div>
						<div class={styles.detailCrops}>
							<LabeledCrop
								label="header"
								frame={frame()!}
								roi={replay.HEADER_TOP_BAND}
							/>
							<LabeledCrop
								label="replay code"
								frame={frame()!}
								roi={replay.REPLAY_CODE_ROI}
							/>
						</div>
					</div>
				)}
			</Show>

			<Show
				when={shownEvent(
					SCOREBOARD_BATTLE_LOG_EVENT_TYPE,
					QUICK_SCOREBOARD_BATTLE_LOG_EVENT_TYPE,
				)}
			>
				{(battleLogEvent) => (
					<div class={styles.detail}>
						<div class={styles.detailStats}>
							<Stat label="timestamp">
								{battleLogEvent().data.timestamp ?? "?"}
							</Stat>
							<Stat label="match scores">
								{JSON.stringify(battleLogEvent().data.matchScores)}
							</Stat>
							<Stat label="winner panel">{winnerSide()}</Stat>
						</div>
						<div class={styles.detailCrops}>
							<LabeledCrop
								label="header top"
								frame={frame()!}
								roi={
									isQuickScoreboardBattleLog()
										? onRawFrame(quick.HEADER_TOP_BAND)
										: bl.HEADER_TOP_BAND
								}
							/>
							<LabeledCrop
								label="header bottom"
								frame={frame()!}
								roi={
									isQuickScoreboardBattleLog()
										? onRawFrame(quick.HEADER_BOTTOM_BAND)
										: bl.HEADER_BOTTOM_BAND
								}
							/>
						</div>
					</div>
				)}
			</Show>

			<Show when={shownEvent(DEATH_EVENT_TYPE)}>
				{(deathEvent) => (
					<div class={styles.detail}>
						<div class={styles.detailStats}>
							<Stat label="weapon" raw={deathEvent().debug?.weaponRaw}>
								{weaponLabel(
									deathEvent().data.weaponType,
									deathEvent().data.weaponId,
								) ?? "?"}
							</Stat>
							<Stat label="name" raw={deathEvent().debug?.nameRaw}>
								{deathEvent().data.name ?? "?"}
							</Stat>
							<Stat label="abilities">
								{deathEvent()
									.data.abilities.map((row) => row.join(" "))
									.join(" | ")}
							</Stat>
						</div>
						<div class={styles.detailCrops}>
							<LabeledCrop
								label="weapon line"
								frame={frame()!}
								roi={death.WEAPON_LINE_ROI}
							/>
							<LabeledCrop
								label="name tag"
								frame={frame()!}
								roi={death.TAG_NAME_OUTER}
							/>
						</div>
					</div>
				)}
			</Show>

			<Show when={shownEvent(MAP_START_EVENT_TYPE)}>
				{(mapStartEvent) => (
					<div class={styles.detail}>
						<div class={styles.detailStats}>
							<Stat label="mode" raw={mapStartEvent().debug?.modeReading}>
								{modeLabel(mapStartEvent().data.mode) ?? "?"}
							</Stat>
							<Stat label="stage" raw={mapStartEvent().debug?.stageReading}>
								{stageLabel(mapStartEvent().data.stage) ?? "?"}
							</Stat>
						</div>
						<div class={styles.detailCrops}>
							<LabeledCrop
								label="mode block"
								frame={frame()!}
								roi={mapStart.MODE_BLOCK_ROI}
								scale={0.75}
							/>
							<LabeledCrop
								label="stage"
								frame={frame()!}
								roi={mapStart.STAGE_ROI}
							/>
						</div>
					</div>
				)}
			</Show>

			<Show when={shownEvent(SCOREBOARD_OWN_EVENT_TYPE)}>
				{(ownEvent) => (
					<div class={styles.detail}>
						<div class={styles.detailStats}>
							<Stat label="weapon" raw={ownEvent().debug?.weaponReading}>
								{mainWeaponLabel(ownEvent().data.weaponId) ?? "?"}
							</Stat>
							<Stat label="abilities">
								{ownEvent()
									.data.abilities.map((row) => row.join(" "))
									.join(" | ")}
							</Stat>
						</div>
						<div class={styles.detailCrops}>
							<LabeledCrop
								label="title band"
								frame={frame()!}
								roi={own.WEAPON_TITLE_BAND}
							/>
							{[0, 1, 2].map((row) => (
								<LabeledCrop
									label={`gear ${row + 1}`}
									frame={frame()!}
									roi={{
										x: own.GEAR_MAIN_CXS[row]! - 36,
										y: own.GEAR_BADGE_CY - 32,
										w: 200,
										h: 64,
									}}
								/>
							))}
						</div>
					</div>
				)}
			</Show>

			<Show when={shownEvent(MINIMAP_EVENT_TYPE)}>
				{(minimapEvent) => (
					<div class={styles.detail}>
						<div class={styles.detailStats}>
							<Stat label="stage">
								{stageLabel(minimapEvent().data.stage) ?? "?"}
							</Stat>
							<Stat label="view">
								{minimapEvent().data.spectator
									? "spectator map"
									: "POV overlay"}
							</Stat>
							<Stat label="team">
								{minimapEvent()
									.data.teammates.map(
										(p) =>
											`${p.self ? "self: " : ""}${p.name ?? "?"} (${mainWeaponLabel(p.weaponId) ?? "?"})${playerFlags(p)}`,
									)
									.join(", ") || "—"}
							</Stat>
							{minimapEvent().data.enemies.length > 0 ? (
								<Stat label="enemies">
									{minimapEvent()
										.data.enemies.map(
											(p) =>
												`${p.name ?? "?"} (${mainWeaponLabel(p.weaponId) ?? "?"})${playerFlags(p)}`,
										)
										.join(", ")}
								</Stat>
							) : null}
						</div>
						{!minimapEvent().data.spectator ? (
							<div class={styles.detailCrops}>
								{minimap.CARD_LAYOUTS.map((card, i) => (
									<LabeledCrop
										label={card.self ? "self card" : `card ${i + 1}`}
										frame={frame()!}
										roi={card.name}
									/>
								))}
							</div>
						) : null}
					</div>
				)}
			</Show>

			<Show when={shownEvent(OBJECTIVE_EVENT_TYPE)}>
				{(objectiveEvent) => {
					const status = () =>
						active()?.events.find((e) => e.type === PLAYER_STATUS_EVENT_TYPE) as
							| EventOfType<typeof PLAYER_STATUS_EVENT_TYPE>
							| undefined;
					const penalty = () => {
						const data = objectiveEvent().data;
						return data.mode === "SZ" ? data.penalty : null;
					};
					const position = () => {
						const data = objectiveEvent().data;
						return data.mode === "SZ" ? null : data.position;
					};
					return (
						<div class={styles.detail}>
							<div class={styles.detailStats}>
								<Stat label="timer">
									{formatTimer(objectiveEvent().data.time)}
								</Stat>
								<Stat label="score">
									{objectiveEvent().data.score[0] ?? "?"}–
									{objectiveEvent().data.score[1] ?? "?"}
								</Stat>
								{objectiveEvent().data.mode === "SZ" ? (
									<Stat label="penalty">
										{penalty()?.[0] ?? "—"} / {penalty()?.[1] ?? "—"}
									</Stat>
								) : (
									<Stat label="position">{position() ?? "—"}</Stat>
								)}
								<Stat label="control">
									{objectiveEvent().data.control === 0
										? "left"
										: objectiveEvent().data.control === 1
											? "right"
											: "none"}
								</Stat>
								<Show when={status()}>
									{(shownStatus) => (
										<>
											<Stat label="pitch">
												{(
													shownStatus().debug?.pitches as number[] | undefined
												)?.join(" / ") ?? "?"}
											</Stat>
											<Stat label="special">
												<StatusSlots
													flags={statusFlagsOf(shownStatus().data).special}
													tone="special"
												/>
											</Stat>
											<Stat label="splatted">
												<StatusSlots
													flags={statusFlagsOf(shownStatus().data).dead}
													tone="dead"
												/>
											</Stat>
										</>
									)}
								</Show>
							</div>
							<div class={styles.detailCrops}>
								<LabeledCrop
									label="left count"
									frame={frame()!}
									roi={objective.SCORE_ROIS[0]}
								/>
								<LabeledCrop
									label="timer"
									frame={frame()!}
									roi={objective.TIMER_DIGIT_ROI}
								/>
								<LabeledCrop
									label="right count"
									frame={frame()!}
									roi={objective.SCORE_ROIS[1]}
								/>
								{status()
									? ([0, 1] as const).map((side) => (
											<LabeledCrop
												label={side === 0 ? "left team" : "right team"}
												frame={frame()!}
												roi={objective.STATUS_STRIP_ROIS[side]}
												scale={0.75}
											/>
										))
									: null}
							</div>
						</div>
					);
				}}
			</Show>

			<Show when={shownEvent(KILL_EVENT_TYPE)}>
				{(killEvent) => {
					const killRows = () =>
						(killEvent().debug?.rows ?? []) as { raw?: string }[];
					return (
						<div class={styles.detail}>
							<div class={styles.detailStats}>
								<Stat label="timer" raw={killEvent().debug?.timerRaw}>
									{formatTimer(killEvent().data.time)}
								</Stat>
								<For each={killEvent().data.names} keyed={false}>
									{(name, row) => (
										<Stat label={`row ${row}`} raw={killRows()[row]?.raw}>
											{name() ?? "?"}
										</Stat>
									)}
								</For>
							</div>
							<div class={styles.detailCrops}>
								<For each={killEvent().data.names} keyed={false}>
									{(_, row) => (
										<LabeledCrop
											label={`row ${row}`}
											frame={frame()!}
											roi={kill.textRoi(row)}
										/>
									)}
								</For>
								<LabeledCrop
									label="timer"
									frame={frame()!}
									roi={objective.TIMER_DIGIT_ROI}
								/>
							</div>
						</div>
					);
				}}
			</Show>

			<Show when={scoreboardEvent()}>
				{(scoreboard) => (
					<table class={styles.inspector}>
						<thead>
							<tr>
								<th>row</th>
								<th>weapon crop</th>
								<th>top candidates</th>
								<th>name</th>
								<th>paint</th>
								<th>stats (splats / deaths / specials)</th>
							</tr>
						</thead>
						<tbody>
							<For each={rowRois()} keyed={false}>
								{(roi, i) => {
									const player = () => scoreboard().data.players[i];
									const dbg = () => rows()[i];
									return (
										<tr>
											<td>{i}</td>
											<td>
												<RoiCrop frame={frame()!} roi={roi().weapon} />
											</td>
											<td>
												<div
													class={[styles.candidates, styles.weaponCandidates]}
												>
													<For each={dbg()?.weapon?.top}>
														{(c) => (
															<span class={styles.candidate}>
																<img
																	class={styles.weaponIcon}
																	src={`${mainWeaponImageUrl(Number(c.id) as MainWeaponId)}.avif`}
																	alt={c.id}
																/>
																{c.id}
																<span class="text-xxs text-lighter">
																	{c.score.toFixed(3)}
																</span>
															</span>
														)}
													</For>
												</div>
											</td>
											<td>
												<RoiCrop frame={frame()!} roi={roi().name} />
												<b>{player()?.name || "—"}</b>{" "}
												<span class="text-xxs text-lighter">
													{dbg()?.nameScore.toFixed(3)}
												</span>
											</td>
											<td>
												<RoiCrop frame={frame()!} roi={roi().paint} />
												<b>{player()?.paint ?? "—"}</b>{" "}
												<span class="text-xxs text-lighter">
													{dbg()?.paintScore.toFixed(3)}
												</span>
											</td>
											<td>
												<div class={styles.candidates}>
													{([0, 1, 2] as const).map((s) => (
														<span class={styles.candidate}>
															<RoiCrop
																frame={frame()!}
																roi={roi().stats[s]}
																scale={2}
															/>
															<b>
																{[player()?.ka, player()?.d, player()?.s][s] ??
																	"—"}
															</b>
															<span class="text-xxs text-lighter">
																{dbg()?.statScores[s].toFixed(2)}
															</span>
														</span>
													))}
												</div>
											</td>
										</tr>
									);
								}}
							</For>
						</tbody>
					</table>
				)}
			</Show>
		</div>
	);
}
