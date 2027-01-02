/**
 * "Raw detections" export: one row per detected event. Types share columns
 * where they overlap, and a scoreboard's eight player rows (or the minimap's
 * cards, or the objective HUD's icon strip) pack into one cell. Positions are
 * reported relative to `originT` (a live session's first event, 0 for a file).
 */

import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { isoString } from "~/utils/dates";
import { formatMinutesSeconds } from "~/utils/duration";
import { DEATH_EVENT_TYPE } from "../detectors/death/index";
import { KILL_EVENT_TYPE } from "../detectors/kill/index";
import { MAP_START_EVENT_TYPE } from "../detectors/map-start/index";
import {
	MINIMAP_EVENT_TYPE,
	type MinimapData,
} from "../detectors/minimap/index";
import { OBJECTIVE_EVENT_TYPE } from "../detectors/objective/index";
import {
	PLAYER_STATUS_EVENT_TYPE,
	type PlayerStatusData,
	slotStateOf,
} from "../detectors/objective/player-status";
import {
	STRIP_WEAPONS_EVENT_TYPE,
	type StripWeaponsData,
} from "../detectors/objective/strip-weapons";
import { QUICK_SCOREBOARD_BATTLE_LOG_EVENT_TYPE } from "../detectors/quick-scoreboard-battle-log/index";
import {
	SCOREBOARD_EVENT_TYPE,
	type ScoreboardData,
} from "../detectors/scoreboard/index";
import { SCOREBOARD_BATTLE_LOG_EVENT_TYPE } from "../detectors/scoreboard-battle-log/index";
import {
	SCOREBOARD_BATTLE_LOG_REPLAY_EVENT_TYPE,
	type ScoreboardBattleLogReplayData,
} from "../detectors/scoreboard-battle-log-replay/index";
import { SCOREBOARD_OWN_EVENT_TYPE } from "../detectors/scoreboard-own/index";
import { X_RANK_POSITION_EVENT_TYPE } from "../detectors/x-rank/position";
import { X_SET_COUNT_EVENT_TYPE } from "../detectors/x-rank/set-count";
import { X_SET_RESULT_EVENT_TYPE } from "../detectors/x-rank/set-result";
import {
	type DetectedEvent,
	isComplete,
	type XBattleCardEvent,
} from "../events";
import * as FieldScores from "../field-scores";
import { formatTime } from "../format";
import {
	lobbyLabel,
	mainWeaponLabel,
	modeLabel,
	stageLabel,
	weaponLabel,
	xRankPositionLabel,
	xSetCountLabel,
	xSetResultLabel,
} from "../labels";
import { type CsvCell, toCsv } from "./csv";

/** `t` is video/stream time in seconds. */
export type CsvEvent = DetectedEvent & {
	/** wall-clock time of detection (live capture only) */
	detectedAt?: number;
};

const HEADER = [
	"type",
	"time",
	"t_seconds",
	"detected_at",
	"mean_score",
	"complete",
	"lobby",
	"mode",
	"stage",
	"winner_score",
	"loser_score",
	"pov",
	"weapon",
	"name",
	"abilities",
	"players",
	"replay_code",
	"replay_timestamp",
];

export function eventsToCsv(events: readonly CsvEvent[], originT = 0): string {
	return toCsv(
		HEADER,
		events.map((event) => eventCells(event, originT)),
	);
}

/** [head, clothes, shoes] rows of [main, sub, sub, sub] ability ids */
function formatAbilities(rows: string[][]): string {
	return rows.map((row) => row.join("+")).join(" | ");
}

/** the minimap's flat [head, clothes, shoes] main-ability row */
function formatMinimapAbilities(abilities: (string | null)[]): string {
	return abilities.map((a) => a ?? "?").join("+");
}

function formatMinimapPlayers(data: MinimapData): string {
	const fmt = (
		label: string,
		p: {
			name: string | null;
			weaponId: number | null;
			abilities: (string | null)[];
			dead: boolean;
			specialReady: boolean;
		},
	) =>
		`${label} ${p.name ?? "?"} · ${mainWeaponLabel(p.weaponId as MainWeaponId | null) ?? "?"} · ${formatMinimapAbilities(p.abilities)}` +
		`${p.dead ? " · splatted" : ""}${p.specialReady ? " · special" : ""}`;
	return [
		...data.teammates.map((p, i) => fmt(p.self ? "self" : `ally${i + 1}`, p)),
		...data.enemies.map((p, i) => fmt(`enemy${i + 1}`, p)),
	].join("; ");
}

/** one team's four slots as top-candidate weapon names, ✕ = splatted */
function formatStripWeaponsSide(data: StripWeaponsData, side: 0 | 1): string {
	return data.slots[side]
		.map((candidates) =>
			candidates === null
				? "✕"
				: (mainWeaponLabel(candidates[0]?.weaponId ?? null) ?? "?"),
		)
		.join(" | ");
}

/** one team's four icons as ✕ splatted / ★ special ready / · alive (or an empty seat), each as its read favors */
function formatPlayerStatusSide(data: PlayerStatusData, side: 0 | 1): string {
	return data.slots[side]
		.map((evidence) => {
			const state = slotStateOf(evidence);
			return state === "dead" ? "✕" : state === "ready" ? "★" : "·";
		})
		.join("");
}

function formatPlayers(data: ScoreboardData): string {
	return data.players
		.map(
			(p, i) =>
				`${i < 4 ? "W" : "L"} ${p.name} · ${p.weaponId ?? "?"} · ${p.paint ?? "?"}p ` +
				`${p.ka ?? "?"}/${p.d ?? "?"}/${p.s ?? "?"}`,
		)
		.join("; ");
}

function xRankLabel(event: XBattleCardEvent): string {
	if (event.type === X_SET_COUNT_EVENT_TYPE) {
		return `set ${xSetCountLabel(event.data)}`;
	}
	if (event.type === X_SET_RESULT_EVENT_TYPE) {
		return `set over ${xSetResultLabel(event.data)}`;
	}
	return `position ${xRankPositionLabel(event.data)}`;
}

function eventCells(event: CsvEvent, originT: number): CsvCell[] {
	const t = event.t - originT;
	const base: CsvCell[] = [
		event.type,
		formatTime(t),
		Math.round(t * 1000) / 1000,
		event.detectedAt === undefined
			? ""
			: isoString(Temporal.Instant.fromEpochMilliseconds(event.detectedAt)),
		Math.round(FieldScores.mean(event.scores) * 1000) / 1000,
		isComplete(event) ? "yes" : "no",
	];
	switch (event.type) {
		case DEATH_EVENT_TYPE: {
			const d = event.data;
			return [
				...base,
				"",
				"",
				"",
				"",
				"",
				"",
				weaponLabel(d.weaponType, d.weaponId),
				d.name,
				formatAbilities(d.abilities),
				"",
				"",
				"",
			];
		}
		case MAP_START_EVENT_TYPE: {
			const d = event.data;
			return [
				...base,
				"",
				modeLabel(d.mode),
				stageLabel(d.stage),
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				"",
			];
		}
		case SCOREBOARD_OWN_EVENT_TYPE: {
			const d = event.data;
			return [
				...base,
				lobbyLabel(d.lobby),
				modeLabel(d.mode),
				stageLabel(d.stage),
				"",
				"",
				"",
				mainWeaponLabel(d.weaponId),
				"",
				formatAbilities(d.abilities),
				"",
				"",
				"",
			];
		}
		case KILL_EVENT_TYPE: {
			const d = event.data;
			const clock = d.time === null ? "" : `${formatMinutesSeconds(d.time)} · `;
			return [
				...base,
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				// oldest first, the order the splats happened
				`${clock}${d.names
					.toReversed()
					.map((name) => name ?? "?")
					.join(" | ")}`,
				"",
				"",
				"",
				"",
			];
		}
		case OBJECTIVE_EVENT_TYPE: {
			const d = event.data;
			const sideText = (side: 0 | 1) =>
				`${d.score[side] ?? "?"}${d.mode === "SZ" && d.penalty[side] !== null ? ` (+${d.penalty[side]})` : ""}${d.control === side ? " ctrl" : ""}`;
			const clock = d.time === null ? "" : `${formatMinutesSeconds(d.time)} · `;
			const position =
				d.mode !== "SZ" && d.position !== null ? ` @ ${d.position}` : "";
			return [
				...base,
				"",
				modeLabel(d.mode),
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				`${clock}${sideText(0)} vs ${sideText(1)}${position}`,
				"",
				"",
			];
		}
		case MINIMAP_EVENT_TYPE: {
			const d = event.data;
			const self = d.teammates.find((p) => p.self);
			return [
				...base,
				"",
				"",
				stageLabel(d.stage),
				"",
				"",
				self?.name,
				self ? mainWeaponLabel(self.weaponId) : "",
				"",
				self ? formatMinimapAbilities(self.abilities) : "",
				formatMinimapPlayers(d),
				"",
				"",
			];
		}
		case PLAYER_STATUS_EVENT_TYPE: {
			const d = event.data;
			const clock = d.time === null ? "" : `${formatMinutesSeconds(d.time)} · `;
			return [
				...base,
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				`${clock}${formatPlayerStatusSide(d, 0)} vs ${formatPlayerStatusSide(d, 1)}`,
				"",
				"",
			];
		}
		case STRIP_WEAPONS_EVENT_TYPE: {
			const d = event.data;
			const clock = d.time === null ? "" : `${formatMinutesSeconds(d.time)} · `;
			return [
				...base,
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				`${clock}${formatStripWeaponsSide(d, 0)} vs ${formatStripWeaponsSide(d, 1)}`,
				"",
				"",
			];
		}
		case X_SET_COUNT_EVENT_TYPE:
		case X_SET_RESULT_EVENT_TYPE:
		case X_RANK_POSITION_EVENT_TYPE: {
			const d = event.data;
			return [
				...base,
				"",
				modeLabel(d.mode),
				"",
				"",
				"",
				"",
				"",
				"",
				"",
				xRankLabel(event),
				"",
				"",
			];
		}
		case SCOREBOARD_EVENT_TYPE:
		case SCOREBOARD_BATTLE_LOG_EVENT_TYPE:
		case QUICK_SCOREBOARD_BATTLE_LOG_EVENT_TYPE:
		case SCOREBOARD_BATTLE_LOG_REPLAY_EVENT_TYPE: {
			// the scoreboard reads share the base shape
			const d: ScoreboardData &
				Partial<
					Pick<ScoreboardBattleLogReplayData, "timestamp" | "replayCode">
				> = event.data;
			return [
				...base,
				lobbyLabel(d.lobby),
				modeLabel(d.mode),
				stageLabel(d.stage),
				d.matchScores[0],
				d.matchScores[1],
				d.povIndex === null ? "" : d.players[d.povIndex]?.name,
				"",
				"",
				"",
				formatPlayers(d),
				d.replayCode ?? "",
				d.timestamp ?? "",
			];
		}
		default:
			return [...base, ...Array(HEADER.length - base.length).fill("")];
	}
}
