/**
 * A plan: up to six tabs, each the board of a 4v4 game on one map (the
 * `PlanDocument`). Positions are in map coordinates, i.e. pixels of the
 * 1920×1080 map render, never screen pixels. Only what the user decided is
 * stored: a weapon is its id, ranges, images and map data are derived when
 * drawing.
 */
import { nanoid } from "nanoid";
import { BROADCAST_INK_COLORS } from "~/features/broadcast/broadcast-constants";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";

/** Width and height of the map render that map coordinates refer to. */
export const MAP_SIZE = { width: 1920, height: 1080 } as const;

/** Side of one ink cell in map coordinates. */
export const INK_CELL_SIZE = 20;

/** Ink grid columns and rows, covering the whole render. */
export const INK_GRID = {
	columns: MAP_SIZE.width / INK_CELL_SIZE,
	rows: MAP_SIZE.height / INK_CELL_SIZE,
} as const;

/** How far from a player's position their token is grabbed, in map coordinates. */
export const TOKEN_RADIUS = 32;

/** Radius of the disc of a thrown sub or placed special, in map coordinates. */
export const MARKER_RADIUS = 17;

/** Player slots per team, slots `0–3` belong to team A and `4–7` to team B. */
export const SLOTS_PER_TEAM = 4;

/** A player is in exactly one of these, the toggles of {@link PlanPlayer} come on top. */
export const PLAYER_STATUSES = [
	"normal",
	"sharking",
	"jumping",
	"dead",
] as const;

/** Longest label shown under a token and in its slot. */
export const PLAYER_LABEL_MAX_LENGTH = 16;

/** Most tabs a plan holds. */
export const MAX_TABS = 6;

/** Longest name of a tab. */
export const TAB_NAME_MAX_LENGTH = 24;

/** Longest text label drawn on the map. */
export const DRAWING_TEXT_MAX_LENGTH = 200;

/** Stroke width or font size of a drawing, the pixels decided by the renderer. */
export const DRAWING_SIZES = ["S", "M", "L"] as const;

/** How the line of a pen stroke, arrow, line or shape is drawn. */
export const LINE_STYLES = ["solid", "dashed", "dotted"] as const;

/** How far a text label can be shrunk or grown from its size's font. */
export const TEXT_SCALE_LIMITS = { min: 0.25, max: 8 } as const;

const DEFAULT_INK_PAIR = BROADCAST_INK_COLORS.find(
	(pair) => pair.key === "lockOrangeBlue",
)!;

/** Default team colours: the game's colour lock pair, blue for team A and orange for team B, told apart with every kind of colour blindness. */
export const DEFAULT_TEAM_COLORS = [
	DEFAULT_INK_PAIR.b.toLowerCase(),
	DEFAULT_INK_PAIR.a.toLowerCase(),
] as const;

/** A position in map coordinates. */
export type Point = [x: number, y: number];

/** `0` team A, `1` team B. */
export type TeamIndex = 0 | 1;

/** Index into {@link PlanDocument.slots}, `0–3` team A, `4–7` team B. */
export type SlotIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** See {@link PLAYER_STATUSES}. */
export type PlayerStatus = (typeof PLAYER_STATUSES)[number];

/** See {@link DRAWING_SIZES}. */
export type DrawingSize = (typeof DRAWING_SIZES)[number];

/** See {@link LINE_STYLES}. */
export type LineStyle = (typeof LINE_STYLES)[number];

/** What a team looks like, its players being slots of {@link PlanDocument.slots}. */
export interface PlanTeam {
	/** `#rrggbb` */
	color: string;
}

/** The player of one slot and their token. */
export interface PlanPlayer {
	/** The kit, alt kits being weapons of their own. */
	weaponId: MainWeaponId;
	label: string;
	status: PlayerStatus;
	specialActive: boolean;
	radiusShown: boolean;
	/** Off the map but still in the slot, keeping its position for when it is shown again. */
	hidden: boolean;
	/** `null` while not yet placed on the map. */
	position: Point | null;
	/**
	 * Where a special used from the player (Trizooka, Reefslider…) is aimed, as an offset from the
	 * token. Left out for the farthest it reaches towards the enemy's side, see `PlanReach`.
	 */
	specialAim?: Point;
}

/** A thrown sub or a placed special of the player in slot `owner`, the weapon read from the player's kit. */
export interface PlanMarker {
	id: string;
	kind: "sub" | "special";
	owner: SlotIndex;
	position: Point;
}

interface DrawingBase {
	id: string;
	/** `#rrggbb` */
	color: string;
	size: DrawingSize;
}

interface LinedDrawingBase extends DrawingBase {
	/** Left out for a solid line. */
	lineStyle?: Exclude<LineStyle, "solid">;
}

/** A freehand pen stroke. */
export interface StrokeDrawing extends LinedDrawingBase {
	type: "stroke";
	points: Point[];
}

/** Line, rectangle and ellipse are spanned by two corners. */
export interface SpanDrawing extends LinedDrawingBase {
	type: "line" | "rectangle" | "ellipse";
	from: Point;
	to: Point;
}

/** A piece on the map an arrow's end can be attached to: a player's token or a marker. */
export type PieceRef =
	| { type: "player"; slot: SlotIndex }
	| { type: "marker"; id: string };

/**
 * An arrow from `from` to `to`, curved by `bend`. An end attached to a piece is drawn at the
 * piece wherever it is, `from` or `to` keeping where the end was when it was attached, see
 * `PlanArrows`.
 */
export interface ArrowDrawing extends LinedDrawingBase {
	type: "arrow";
	from: Point;
	to: Point;
	/** How far the middle of the curve is from the middle of the straight line between its ends, to the right of the way it points; left out when straight. */
	bend?: number;
	fromPiece?: PieceRef;
	toPiece?: PieceRef;
}

/** A text label, `position` being its top left corner. */
export interface TextDrawing extends DrawingBase {
	type: "text";
	position: Point;
	text: string;
	/** Resized from its size's font by this factor, `1` when left out. */
	scale?: number;
}

/** Anything drawn with the drawing tools. */
export type PlanDrawing =
	| StrokeDrawing
	| SpanDrawing
	| ArrowDrawing
	| TextDrawing;

/** A drawing with a line, which can be dashed or dotted. */
export type LinedDrawing = Exclude<PlanDrawing, TextDrawing>;

/** `0` neutral, `1` team A, `2` team B. */
export type InkCell = 0 | 1 | 2;

/** Where the rainmaker is: `null` on its pedestal, dropped somewhere, or carried by a player. */
export type RainmakerState =
	| null
	| { position: Point }
	| { carrier: SlotIndex };

/**
 * The mode played and the state of its objective, ids referring to the map data of the stage and mode.
 * Changing the mode replaces it whole, which is what resets the objective.
 */
export type PlanObjective =
	| { mode: "TW" }
	| {
			mode: "SZ";
			/** Owners by zone id, neutral zones left out. */
			zones: Record<string, TeamIndex>;
	  }
	| {
			mode: "TC";
			/** Ids of the track's checkpoints (see `MapTower`), in no order. */
			clearedCheckpoints: string[];
			/** The tower's place on its track as a fraction, from the goal in team A's base (0) to the one in team B's (1), `null` where it starts. */
			tower: number | null;
			/** Slots of the players playing the tower, their tokens moving with it. */
			riders: SlotIndex[];
	  }
	| {
			mode: "RM";
			/** Ids of the map's checkpoints (see `MapMarks.checkpointIds`), in no order. One of a team's stands for all of them, see `MapMarks.hasClearedCheckpoint`. */
			clearedCheckpoints: string[];
			rainmaker: RainmakerState;
	  }
	| {
			mode: "CB";
			/** The team whose basket is open, at most one at a time. */
			openBasket: TeamIndex | null;
	  };

/**
 * Variants of a stage with a layout of their own, the standard layout having none: what a stage
 * that changes during a game looks like later on. Mahi-Mahi Resort once the water has gone down,
 * Wahoo World with its bridges at the other end of their way, Museum d'Alfonsino with its doors
 * halfway through a turn and after it, Marlin Airport with its propeller lifts at the far end of
 * their way, and Bluefin Depot's Splat Zones with the middle, zone and all, moved to either side.
 */
export const MAP_VARIANTS = [
	"lowTide",
	"bridgesMoved",
	"midTurn",
	"turned",
	"propellersMoved",
	"centreLeft",
	"centreRight",
] as const;

/** See {@link MAP_VARIANTS}. */
export type MapVariant = (typeof MAP_VARIANTS)[number];

/** The board of one tab, see the top of this file. */
export interface PlanDocument {
	/** `null` for a blank map: no stage pictured, the whole render to plan on. */
	stageId: StageId | null;
	/** Left out for the stage's standard layout, e.g. Mahi-Mahi Resort at high tide. */
	variant?: MapVariant;
	teams: [PlanTeam, PlanTeam];
	/** Always eight entries, `null` for an empty slot. */
	slots: Array<PlanPlayer | null>;
	/** Drawn in this order, last on top. */
	markers: PlanMarker[];
	/** Drawn in this order, last on top. */
	drawings: PlanDrawing[];
	/** {@link INK_GRID} cells row by row from the top left. */
	ink: InkCell[];
	objective: PlanObjective;
}

/** One tab of a plan. */
export interface PlanTab {
	id: string;
	/** Empty for a tab known by its number. */
	name: string;
	board: PlanDocument;
}

/** A whole plan: one to {@link MAX_TABS} tabs, in the order of the tab bar. */
export interface Plan {
	tabs: PlanTab[];
}

/** An empty board of the given map (`stageId: null` for a blank one): no players, drawings or ink. */
export function empty({
	stageId,
	mode,
}: {
	stageId: StageId | null;
	mode: ModeShort;
}): PlanDocument {
	return {
		stageId,
		teams: [
			{ color: DEFAULT_TEAM_COLORS[0] },
			{ color: DEFAULT_TEAM_COLORS[1] },
		],
		slots: Array.from({ length: SLOTS_PER_TEAM * 2 }, () => null),
		markers: [],
		drawings: [],
		ink: emptyInk(),
		objective: emptyObjective(mode),
	};
}

/** Objective state of a mode at the start of a game: zones neutral, nothing cleared, objects where they spawn. */
export function emptyObjective(mode: ModeShort): PlanObjective {
	switch (mode) {
		case "TW":
			return { mode };
		case "SZ":
			return { mode, zones: {} };
		case "TC":
			return { mode, clearedCheckpoints: [], tower: null, riders: [] };
		case "RM":
			return { mode, clearedCheckpoints: [], rainmaker: null };
		case "CB":
			return { mode, openBasket: null };
	}
}

/** A player as added to a slot: normal status, every toggle off, not placed. */
export function newPlayer(weaponId: MainWeaponId): PlanPlayer {
	return {
		weaponId,
		label: "",
		status: "normal",
		specialActive: false,
		radiusShown: false,
		hidden: false,
		position: null,
	};
}

/** A new id for a tab, a marker or a drawing. */
export function newId() {
	return nanoid(8);
}

/** The team a slot belongs to. */
export function teamOfSlot(slot: SlotIndex): TeamIndex {
	return slot < SLOTS_PER_TEAM ? 0 : 1;
}

/** The slot of the player carrying the Rainmaker, `null` when nobody is or outside Rainmaker. */
export function rainmakerCarrier(document: PlanDocument): SlotIndex | null {
	const { objective } = document;
	if (objective.mode !== "RM" || !objective.rainmaker) return null;

	return "carrier" in objective.rainmaker ? objective.rainmaker.carrier : null;
}

/** The slots of the players playing the tower, none outside Tower Control. */
export function towerRiders(document: PlanDocument): SlotIndex[] {
	return document.objective.mode === "TC" ? document.objective.riders : [];
}

function emptyInk(): InkCell[] {
	return Array.from({ length: INK_GRID.columns * INK_GRID.rows }, () => 0);
}
