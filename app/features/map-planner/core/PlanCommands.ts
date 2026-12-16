/**
 * User actions expressed as the operations they apply, often on more than one
 * object. Applied together through the editor they are one undo step.
 */
import * as R from "remeda";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import * as PlanArrows from "./PlanArrows";
import {
	type ArrowDrawing,
	DRAWING_TEXT_MAX_LENGTH,
	type DrawingSize,
	emptyObjective,
	type InkCell,
	type LineStyle,
	type MapVariant,
	newId,
	newPlayer,
	type PlanDocument,
	type PlanDrawing,
	type PlanMarker,
	type PlayerStatus,
	type Point,
	rainmakerCarrier,
	SLOTS_PER_TEAM,
	type SlotIndex,
	TEXT_SCALE_LIMITS,
	type TeamIndex,
	teamOfSlot,
	towerRiders,
} from "./PlanDocument";
import * as PlanGeometry from "./PlanGeometry";
import * as PlanInk from "./PlanInk";
import * as PlanKit from "./PlanKit";
import * as PlanMap from "./PlanMap";
import type { PlanOperation } from "./PlanOperation";
import * as PlanReach from "./PlanReach";

/** Distance from the map's left (team A) or right (team B) edge of tokens placed without a position. */
const TEAM_SIDE_INSET = 60;
/** Most vertical distance between the tokens of one team placed without a position. */
const PLACED_TOKEN_SPACING = 140;
/** How far from its player's token a new marker lands. */
const MARKER_DISTANCE = 70;
/** Angle between the markers of one player, so a new one doesn't land on the last. */
const MARKER_ANGLE_STEP = Math.PI / 5;
/** A marker this close to a spot round the token takes it, the next marker going a step further. */
const MARKER_SPOT_RADIUS = 20;
/** Most sub markers a player has on the map, a new throw replacing the oldest. */
const MAX_SUBS_PER_PLAYER = 2;
/** A team painting over a zone takes it once its ink covers this share of the zone's area. */
const ZONE_INKED_SHARE = 0.5;
/** Seats beside the tower, rings around its middle in map pixels, the inner one filled first. Six tokens fit the inner ring side by side. */
const TOWER_SEAT_RINGS = [
	{ radius: 58, seats: 6 },
	{ radius: 116, seats: 12 },
];
/** A seat this near another token, in map pixels, is taken. */
const TOWER_SEAT_SPACING = 50;
/** Statuses a player can carry the Rainmaker in, any other dropping it. */
const RAINMAKER_STATUSES: PlayerStatus[] = ["normal", "sharking"];
/** A bent arrow straightens when its middle is dragged nearer than this to the straight line, in map pixels. */
const STRAIGHT_ARROW_SNAP = 12;

/**
 * Moves the plan to another map (`stageId: null` for a blank one), or another layout of the same
 * stage. The players stay in their slots with their tokens back on their team's side (hidden ones
 * staying hidden), and everything drawn on the old map goes: markers, drawings, ink and the
 * objective's state. Nothing when the map doesn't change.
 */
export function switchMap(
	document: PlanDocument,
	{ stageId, variant }: { stageId: StageId | null; variant?: MapVariant },
): PlanOperation[] {
	const nextVariant =
		variant &&
		PlanMap.variantsOf(stageId, document.objective.mode).includes(variant)
			? variant
			: undefined;
	if (document.stageId === stageId && document.variant === nextVariant) {
		return [];
	}
	const nextBounds = PlanMap.boundsOfPlan({
		stageId,
		variant: nextVariant,
		objective: document.objective,
	});

	return [
		{ type: "updateBoard", patch: { stageId, variant: nextVariant } },
		...document.slots.flatMap((player, index): PlanOperation[] => {
			const slot = index as SlotIndex;
			if (!player) return [];

			return [
				{
					type: "updatePlayer",
					slot,
					patch: { position: teamSidePosition(slot, nextBounds) },
				},
			];
		}),
		...document.markers.map(
			(marker): PlanOperation => ({ type: "removeMarker", id: marker.id }),
		),
		...document.drawings.map(
			(drawing): PlanOperation => ({ type: "removeDrawing", id: drawing.id }),
		),
		...clearedInk(document),
		{
			type: "setObjective",
			objective: emptyObjective(document.objective.mode),
		},
	];
}

/**
 * Moves the plan on to the next layout variant of its stage, back to the standard layout after the
 * last: what a stage that changes during a game looks like later on (see `MAP_VARIANTS`).
 * Everything on the board stays. Nothing for a stage without variants.
 */
export function switchPhase(document: PlanDocument): PlanOperation[] {
	const phases = [
		undefined,
		...PlanMap.variantsOf(document.stageId, document.objective.mode),
	];
	if (phases.length === 1) return [];

	const next = phases[(phases.indexOf(document.variant) + 1) % phases.length];
	return [{ type: "updateBoard", patch: { variant: next } }];
}

/**
 * Takes everything off the board: players, markers, drawings, ink and the objective's state. The
 * map, mode, layout and team colours stay. Nothing when the board is already empty.
 */
export function clearBoard(document: PlanDocument): PlanOperation[] {
	const objective = emptyObjective(document.objective.mode);

	return [
		...document.markers.map(
			(marker): PlanOperation => ({ type: "removeMarker", id: marker.id }),
		),
		...document.drawings.map(
			(drawing): PlanOperation => ({ type: "removeDrawing", id: drawing.id }),
		),
		...document.slots.flatMap((player, index): PlanOperation[] =>
			player
				? [{ type: "setPlayer", slot: index as SlotIndex, player: null }]
				: [],
		),
		...clearedInk(document),
		...(R.isDeepEqual(document.objective, objective)
			? []
			: [{ type: "setObjective", objective } satisfies PlanOperation]),
	];
}

/**
 * Switches the mode, which resets the objective's state, and the layout to the standard one when
 * the stage hasn't the plan's in the new mode. Nothing when the mode is the same.
 */
export function switchMode(
	document: PlanDocument,
	mode: ModeShort,
): PlanOperation[] {
	if (document.objective.mode === mode) return [];

	const keepsVariant =
		!document.variant ||
		PlanMap.variantsOf(document.stageId, mode).includes(document.variant);
	return [
		{ type: "setObjective", objective: emptyObjective(mode) },
		...(keepsVariant
			? []
			: [
					{
						type: "updateBoard",
						patch: { variant: undefined },
					} satisfies PlanOperation,
				]),
	];
}

/**
 * Gives the slot a player with `weaponId`, placed on its team's side of the map unless
 * `onMap: false` (e.g. while it is being dragged onto the map), or switches the weapon of the
 * player already there.
 * A switch keeps the token where it is and its label and status, but ends the special and
 * removes the thrown subs and placed special, which belonged to the old kit.
 */
export function setWeapon(
	document: PlanDocument,
	slot: SlotIndex,
	weaponId: MainWeaponId,
	{ onMap = true }: { onMap?: boolean } = {},
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player) {
		return [
			{
				type: "setPlayer",
				slot,
				player: {
					...newPlayer(weaponId),
					position: onMap
						? teamSidePosition(slot, PlanMap.boundsOfPlan(document))
						: null,
				},
			},
		];
	}
	if (player.weaponId === weaponId) return [];

	return [
		...removedMarkersOf(document, slot),
		{
			type: "updatePlayer",
			slot,
			patch: { weaponId, specialActive: false },
		},
	];
}

/**
 * Empties the slot, taking the token and everything it threw or placed off the map. A Rainmaker
 * the player carried is dropped where they stood, and the tower they played goes on without them.
 */
export function emptySlot(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	if (!document.slots[slot]) return [];

	return [
		...removedMarkersOf(document, slot),
		...droppedRainmakerOf(document, slot),
		...leftTowerOf(document, slot),
		{ type: "setPlayer", slot, player: null },
	];
}

/**
 * Puts the slot's token on the map: at `position` (clamped to the map) when given, otherwise
 * back where it was hidden or, if never placed, on its team's side of the map. Nothing for an
 * empty slot or a token already on the map without a new position.
 */
export function placePlayer(
	document: PlanDocument,
	slot: SlotIndex,
	position?: Point,
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player) return [];

	if (!position && player.position && !player.hidden) return [];

	const placed = position
		? clampedToMap(document, position)
		: (player.position ??
			teamSidePosition(slot, PlanMap.boundsOfPlan(document)));
	return [
		{
			type: "updatePlayer",
			slot,
			patch: { position: placed, hidden: false },
		},
		...thrownMarkersFollowing(document, slot, placed),
	];
}

/**
 * Puts the player in `status`. Any status but normal ends the special, the special's marker
 * staying where it was placed, and gets them off the tower, and dead or jumping drops the
 * Rainmaker where they stand. Nothing when it already is.
 */
export function setStatus(
	document: PlanDocument,
	slot: SlotIndex,
	status: PlayerStatus,
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player || player.status === status) return [];

	return [
		...(RAINMAKER_STATUSES.includes(status)
			? []
			: droppedRainmakerOf(document, slot)),
		...(status === "normal" ? [] : leftTowerOf(document, slot)),
		{
			type: "updatePlayer",
			slot,
			patch:
				status === "normal" ? { status } : { status, specialActive: false },
		},
	];
}

/**
 * Starts or ends the player's special. Starting it brings the player back to normal status, drops
 * the Rainmaker they carry and, for a special placed away from the player (see
 * `PlanKit.isPlacedSpecial`), drops its marker next to the token. Ending it takes that marker off
 * the map.
 */
export function toggleSpecial(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player) return [];

	const specialMarkers = document.markers.filter(
		(marker) => marker.owner === slot && marker.kind === "special",
	);
	if (player.specialActive) {
		return [
			...specialMarkers.map(
				(marker): PlanOperation => ({ type: "removeMarker", id: marker.id }),
			),
			{ type: "updatePlayer", slot, patch: { specialActive: false } },
		];
	}

	const nextPosition = nextMarkerPosition(document, slot);
	const markerPosition =
		nextPosition &&
		clampedToMap(
			document,
			PlanReach.withinThrow(document, slot, nextPosition, "special"),
		);
	const dropsMarker =
		PlanKit.isPlacedSpecial(PlanKit.specialOf(player.weaponId)) &&
		specialMarkers.length === 0 &&
		markerPosition;

	return [
		...droppedRainmakerOf(document, slot),
		{
			type: "updatePlayer",
			slot,
			patch: { specialActive: true, status: "normal" },
		},
		...(dropsMarker
			? [newMarker({ kind: "special", owner: slot, position: markerPosition })]
			: []),
	];
}

/**
 * Drops a marker of the player's sub next to the token, within its throw, replacing their oldest
 * sub marker when they already have {@link MAX_SUBS_PER_PLAYER} on the map. Nothing while the
 * token is off the map.
 */
export function throwSub(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	const subMarkers = document.markers.filter(
		(marker) => marker.owner === slot && marker.kind === "sub",
	);
	const replaced = subMarkers.slice(
		0,
		Math.max(0, subMarkers.length - MAX_SUBS_PER_PLAYER + 1),
	);
	const position = nextMarkerPosition(document, slot);
	if (!position) return [];

	return [
		...replaced.map(
			(marker): PlanOperation => ({ type: "removeMarker", id: marker.id }),
		),
		newMarker({
			kind: "sub",
			owner: slot,
			position: clampedToMap(
				document,
				PlanReach.withinThrow(document, slot, position, "sub"),
			),
		}),
	];
}

/**
 * Switches the player to the next kit of the same weapon (see `PlanKit.nextKit`), like
 * {@link setWeapon} ending the special and removing the old kit's markers.
 */
export function switchKit(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player) return [];

	return setWeapon(document, slot, PlanKit.nextKit(player.weaponId));
}

/**
 * Takes the token off the map, the slot keeping everything else but the Rainmaker, dropped where
 * the token was, and its place on the tower, or puts a token that is off the map back on it (see
 * {@link placePlayer}).
 */
export function toggleHidden(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player) return [];
	if (!isOnMap(document, slot)) return placePlayer(document, slot);

	return [
		...droppedRainmakerOf(document, slot),
		...leftTowerOf(document, slot),
		{ type: "updatePlayer", slot, patch: { hidden: true } },
	];
}

/**
 * Moves a marker to `position`, clamped to the map. A thrown sub's or special's marker stays where
 * it can be thrown from its player's token.
 */
export function moveMarker(
	document: PlanDocument,
	id: string,
	position: Point,
): PlanOperation[] {
	const marker = document.markers.find((candidate) => candidate.id === id);
	if (!marker) return [];

	const landing = PlanReach.withinThrow(
		document,
		marker.owner,
		position,
		marker.kind,
	);

	return [
		{
			type: "updateMarker",
			id,
			patch: { position: clampedToMap(document, landing) },
		},
	];
}

/**
 * Aims the special the player uses from their token (Trizooka, Reefslider…) at `point`, as near
 * it as the special reaches. Nothing when the player isn't using such a special.
 */
export function aimSpecial(
	document: PlanDocument,
	slot: SlotIndex,
	point: Point,
): PlanOperation[] {
	const aim = PlanReach.aimTowards(document, slot, point);
	if (!aim) return [];

	return [
		{
			type: "updatePlayer",
			slot,
			patch: { specialAim: [Math.round(aim[0]), Math.round(aim[1])] },
		},
	];
}

/**
 * Moves drawings by `delta` from where they were in `originals` (e.g. at the start of a drag),
 * the same delta for all so they keep their arrangement, shortened so that none of them leaves
 * `area`, where drawings are kept (see `PlanCamera.drawingArea`).
 */
export function moveDrawings(
	document: PlanDocument,
	originals: PlanDrawing[],
	delta: Point,
	area: PlanGeometry.Box,
): PlanOperation[] {
	const placed = originals.map((original) =>
		original.type === "arrow" ? detachedArrow(document, original) : original,
	);
	const [dx, dy] = PlanGeometry.deltaKeepingInBox(
		placed.flatMap(PlanGeometry.anchorsOf),
		delta,
		area,
	);

	return placed.map((original): PlanOperation => {
		const moved = PlanGeometry.translated(original, [
			Math.round(dx),
			Math.round(dy),
		]);

		switch (moved.type) {
			case "stroke":
				return {
					type: "updateDrawing",
					id: moved.id,
					patch: { points: moved.points },
				};
			case "text":
				return {
					type: "updateDrawing",
					id: moved.id,
					patch: { position: moved.position },
				};
			case "arrow":
				return {
					type: "updateDrawing",
					id: moved.id,
					patch: {
						from: moved.from,
						to: moved.to,
						bend: moved.bend,
						fromPiece: undefined,
						toPiece: undefined,
					},
				};
			default:
				return {
					type: "updateDrawing",
					id: moved.id,
					patch: { from: moved.from, to: moved.to },
				};
		}
	});
}

/**
 * Bends an arrow so that the middle of its curve is as near `point` as it gets, straightening
 * it when that is close to the straight line between its ends.
 */
export function bendArrow(
	document: PlanDocument,
	id: string,
	point: Point,
): PlanOperation[] {
	const drawing = drawingOf(document, id);
	if (drawing?.type !== "arrow") return [];

	const bend = Math.round(PlanArrows.bendTowards(document, drawing, point));

	return [
		{
			type: "updateDrawing",
			id,
			patch: {
				bend: Math.abs(bend) < STRAIGHT_ARROW_SNAP ? undefined : bend,
			},
		},
	];
}

/**
 * Moves one end of an arrow or a line to `point`, kept in `area`. An arrow's end let go on a
 * token or a marker (other than the one its other end is attached to) is attached to that piece,
 * anywhere else it is no longer attached to any.
 */
export function moveDrawingEnd(
	document: PlanDocument,
	id: string,
	end: PlanArrows.ArrowEnd,
	point: Point,
	area: PlanGeometry.Box,
): PlanOperation[] {
	const drawing = drawingOf(document, id);
	if (drawing?.type === "line") {
		return [
			{
				type: "updateDrawing",
				id,
				patch: { [end]: clampedToBox(area, point) },
			},
		];
	}
	if (drawing?.type !== "arrow") return [];

	const pieceKey = end === "from" ? "fromPiece" : "toPiece";
	const otherPiece = end === "from" ? drawing.toPiece : drawing.fromPiece;
	const piece = PlanArrows.pieceAt(document, point);
	const piecePosition =
		piece && !PlanArrows.isSamePiece(piece, otherPiece)
			? PlanArrows.pieceOnMap(document, piece)
			: null;

	return [
		{
			type: "updateDrawing",
			id,
			patch: piecePosition
				? { [end]: clampedToBox(area, piecePosition), [pieceKey]: piece }
				: { [end]: clampedToBox(area, point), [pieceKey]: undefined },
		},
	];
}

/** Removes the drawings of `ids` that exist. */
export function removeDrawings(
	document: PlanDocument,
	ids: string[],
): PlanOperation[] {
	return document.drawings
		.filter((drawing) => ids.includes(drawing.id))
		.map(
			(drawing): PlanOperation => ({ type: "removeDrawing", id: drawing.id }),
		);
}

/**
 * Brings the drawings of `ids` in front of every other drawing or sends them behind all of them,
 * keeping their order among themselves. Only drawings move this way: they stay under the radii,
 * markers and tokens. Nothing when they already are there.
 */
export function reorderDrawings(
	document: PlanDocument,
	ids: string[],
	place: "front" | "back",
): PlanOperation[] {
	const moved = document.drawings.filter((drawing) => ids.includes(drawing.id));
	const others = document.drawings.filter(
		(drawing) => !ids.includes(drawing.id),
	);
	const reordered =
		place === "front" ? [...others, ...moved] : [...moved, ...others];
	if (
		reordered.every((drawing, index) => drawing === document.drawings[index])
	) {
		return [];
	}

	return moved.flatMap((drawing, index): PlanOperation[] => [
		{ type: "removeDrawing", id: drawing.id },
		{
			type: "addDrawing",
			drawing,
			...(place === "back" ? { index } : {}),
		},
	]);
}

/**
 * Gives the drawings of `ids` a colour, size or line style, leaving out those already having it.
 * Texts have no line to style.
 */
export function styleDrawings(
	document: PlanDocument,
	ids: string[],
	style: { color?: string; size?: DrawingSize; lineStyle?: LineStyle },
): PlanOperation[] {
	return document.drawings.flatMap((drawing): PlanOperation[] => {
		if (!ids.includes(drawing.id)) return [];

		const lineStyle = style.lineStyle === "solid" ? undefined : style.lineStyle;
		const patch = {
			...(style.color && style.color !== drawing.color
				? { color: style.color }
				: {}),
			...(style.size && style.size !== drawing.size
				? { size: style.size }
				: {}),
			...(style.lineStyle &&
			drawing.type !== "text" &&
			lineStyle !== drawing.lineStyle
				? { lineStyle }
				: {}),
		};
		if (R.isEmpty(patch)) return [];

		return [{ type: "updateDrawing", id: drawing.id, patch }];
	});
}

/** Sets the text of a text drawing, removing it when nothing but whitespace is left. */
export function setText(
	document: PlanDocument,
	id: string,
	text: string,
): PlanOperation[] {
	const drawing = drawingOf(document, id);
	if (drawing?.type !== "text") return [];
	if (text.trim() === "") return [{ type: "removeDrawing", id }];

	const nextText = text.slice(0, DRAWING_TEXT_MAX_LENGTH);
	if (nextText === drawing.text) return [];

	return [{ type: "updateDrawing", id, patch: { text: nextText } }];
}

/** Spans a rectangle or an ellipse over `box`, kept in `area`. */
export function resizeShape(
	document: PlanDocument,
	id: string,
	box: PlanGeometry.Box,
	area: PlanGeometry.Box,
): PlanOperation[] {
	const drawing = drawingOf(document, id);
	if (drawing?.type !== "rectangle" && drawing?.type !== "ellipse") return [];

	return [
		{
			type: "updateDrawing",
			id,
			patch: {
				from: clampedToBox(area, [box.x, box.y]),
				to: clampedToBox(area, [box.x + box.width, box.y + box.height]),
			},
		},
	];
}

/**
 * Moves a text drawing's top left corner to `position`, kept in `area`, and resizes it by
 * `scale`, within {@link TEXT_SCALE_LIMITS}.
 */
export function scaleText(
	document: PlanDocument,
	id: string,
	{ position, scale }: { position: Point; scale: number },
	area: PlanGeometry.Box,
): PlanOperation[] {
	const drawing = drawingOf(document, id);
	if (drawing?.type !== "text") return [];

	return [
		{
			type: "updateDrawing",
			id,
			patch: {
				position: clampedToBox(area, position),
				scale: Math.min(
					Math.max(scale, TEXT_SCALE_LIMITS.min),
					TEXT_SCALE_LIMITS.max,
				),
			},
		},
	];
}

/** Who controls a zone after a click on it: neutral, then team A, then team B, then neutral again. */
export function cycleZone(
	document: PlanDocument,
	zoneId: string,
): PlanOperation[] {
	if (document.objective.mode !== "SZ") return [];

	const owner = document.objective.zones[zoneId];
	return setZoneOwner(
		document,
		zoneId,
		owner === undefined ? 0 : owner === 0 ? 1 : null,
	);
}

/** Gives a zone to a team, `null` making it neutral. Nothing outside Splat Zones or when it already is. */
export function setZoneOwner(
	document: PlanDocument,
	zoneId: string,
	owner: TeamIndex | null,
): PlanOperation[] {
	if (document.objective.mode !== "SZ") return [];

	const { [zoneId]: current, ...others } = document.objective.zones;
	if ((current ?? null) === owner) return [];

	return [
		{
			type: "updateObjective",
			patch: {
				mode: "SZ",
				zones: owner === null ? others : { ...others, [zoneId]: owner },
			},
		},
	];
}

/**
 * Gives a team the zones its ink has come to cover most of ({@link ZONE_INKED_SHARE}) since
 * `inkBefore`, the ink before the stroke under way: painting over a zone takes it. `areas` are
 * the zones' areas in the map's data, a zone's id being its index. Nothing outside Splat Zones.
 */
export function takeInkedZones(
	document: PlanDocument,
	{
		areas,
		team,
		inkBefore,
	}: { areas: Point[][]; team: TeamIndex; inkBefore: readonly InkCell[] },
): PlanOperation[] {
	if (document.objective.mode !== "SZ") return [];

	const value = team === 0 ? 1 : 2;
	const zones = { ...document.objective.zones };
	for (const [index, area] of areas.entries()) {
		const share = PlanInk.shareIn(document.ink, area, value);
		if (
			share >= ZONE_INKED_SHARE &&
			share > PlanInk.shareIn(inkBefore, area, value)
		) {
			zones[String(index)] = team;
		}
	}
	if (R.isDeepEqual(zones, document.objective.zones)) return [];

	return [{ type: "updateObjective", patch: { mode: "SZ", zones } }];
}

/**
 * Marks a Tower Control or Rainmaker checkpoint cleared, or not cleared again. A team's Rainmaker
 * checkpoints go together, as breaking one opens them all. Nothing in the other modes.
 */
export function toggleCheckpoint(
	document: PlanDocument,
	checkpointId: string,
): PlanOperation[] {
	const { objective } = document;
	if (objective.mode !== "TC" && objective.mode !== "RM") return [];

	const team = checkpointId.split("-")[0];
	const goesWith = (id: string) =>
		objective.mode === "RM" ? id.split("-")[0] === team : id === checkpointId;
	const clearedCheckpoints = objective.clearedCheckpoints.some(goesWith)
		? objective.clearedCheckpoints.filter((id) => !goesWith(id))
		: [...objective.clearedCheckpoints, checkpointId];
	return [
		{
			type: "updateObjective",
			patch:
				objective.mode === "TC"
					? { mode: "TC", clearedCheckpoints }
					: { mode: "RM", clearedCheckpoints },
		},
	];
}

/**
 * Moves the tower to a place on its track (see `MapTower`), `null` putting it back where it
 * starts, and marks the checkpoints it got past on the way (`MapTower.checkpointsPassed`) as
 * cleared. The tokens of the players playing it move along by `shift`, how far the tower moved on
 * the map, kept on the map. Nothing outside Tower Control or when nothing changes.
 */
export function moveTower(
	document: PlanDocument,
	fraction: number | null,
	{
		passedCheckpoints = [],
		shift = [0, 0],
	}: { passedCheckpoints?: string[]; shift?: Point } = {},
): PlanOperation[] {
	const { objective } = document;
	if (objective.mode !== "TC") return [];

	const tower = fraction === null ? null : Math.min(Math.max(fraction, 0), 1);
	const newlyCleared = passedCheckpoints.filter(
		(id) => !objective.clearedCheckpoints.includes(id),
	);
	if (objective.tower === tower && newlyCleared.length === 0) return [];

	const isShifted = shift[0] !== 0 || shift[1] !== 0;
	return [
		{
			type: "updateObjective",
			patch: {
				mode: "TC",
				tower,
				...(newlyCleared.length > 0
					? {
							clearedCheckpoints: [
								...objective.clearedCheckpoints,
								...newlyCleared,
							],
						}
					: {}),
			},
		},
		...(isShifted
			? objective.riders.flatMap((slot) => {
					const position = document.slots[slot]?.position;
					if (!position || !isOnMap(document, slot)) return [];

					const moved = keptInMap(document, [
						position[0] + shift[0],
						position[1] + shift[1],
					]);
					return [
						{
							type: "updatePlayer",
							slot,
							patch: { position: moved },
						} satisfies PlanOperation,
						...thrownMarkersFollowing(document, slot, moved),
					];
				})
			: []),
	];
}

/**
 * Puts the player on the tower, playing it: their token snaps to a seat beside the tower standing
 * at `tower` (a map point), the free one nearest to `near` (the token's own place when left out),
 * and moves along when the tower is moved (see {@link moveTower}). Brings them back to normal
 * status. A player on the tower already just changes seats. Nothing outside Tower Control or while
 * the token is off the map.
 */
export function rideTower(
	document: PlanDocument,
	slot: SlotIndex,
	{ tower, near }: { tower: Point; near?: Point },
): PlanOperation[] {
	const player = document.slots[slot];
	const { objective } = document;
	if (
		objective.mode !== "TC" ||
		!player?.position ||
		!isOnMap(document, slot)
	) {
		return [];
	}

	const seat = towerSeat(document, slot, tower, near ?? player.position);
	return [
		...(objective.riders.includes(slot)
			? []
			: [
					{
						type: "updateObjective",
						patch: { mode: "TC", riders: [...objective.riders, slot] },
					} satisfies PlanOperation,
				]),
		...placePlayer(document, slot, seat),
		...(player.status === "normal"
			? []
			: [
					{
						type: "updatePlayer",
						slot,
						patch: { status: "normal" },
					} satisfies PlanOperation,
				]),
	];
}

/** Gets the player off the tower when they play it, on it otherwise (see {@link rideTower}). */
export function toggleTowerRider(
	document: PlanDocument,
	slot: SlotIndex,
	tower: Point,
): PlanOperation[] {
	return towerRiders(document).includes(slot)
		? leftTowerOf(document, slot)
		: rideTower(document, slot, { tower });
}

/**
 * Drops the Rainmaker at a map point, kept on the map, `null` putting it back where it starts.
 * Nothing outside Rainmaker or when it already is there.
 */
export function moveRainmaker(
	document: PlanDocument,
	position: Point | null,
): PlanOperation[] {
	if (document.objective.mode !== "RM") return [];

	const rainmaker = position
		? { position: clampedToMap(document, position) }
		: null;
	if (R.isDeepEqual(document.objective.rainmaker, rainmaker)) return [];

	return [{ type: "updateObjective", patch: { mode: "RM", rainmaker } }];
}

/**
 * Gives the Rainmaker to the player, taking it from whoever carried it, or drops it where they
 * stand when they carry it already. Taking it ends their special and brings them back to normal
 * status from dead or jumping. Nothing outside Rainmaker or while the token is off the map.
 */
export function toggleRainmaker(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	const player = document.slots[slot];
	if (document.objective.mode !== "RM" || !player || !isOnMap(document, slot)) {
		return [];
	}
	if (rainmakerCarrier(document) === slot) {
		return droppedRainmakerOf(document, slot);
	}

	const patch = {
		...(player.specialActive ? { specialActive: false } : {}),
		...(RAINMAKER_STATUSES.includes(player.status)
			? {}
			: { status: "normal" as const }),
	};
	return [
		{
			type: "updateObjective",
			patch: { mode: "RM", rainmaker: { carrier: slot } },
		},
		...(R.isEmpty(patch)
			? []
			: [{ type: "updatePlayer", slot, patch } satisfies PlanOperation]),
	];
}

/** Opens a team's Clam Blitz basket, which shuts the other team's, or shuts it again. Nothing outside Clam Blitz. */
export function toggleBasket(
	document: PlanDocument,
	team: TeamIndex,
): PlanOperation[] {
	if (document.objective.mode !== "CB") return [];

	return [
		{
			type: "updateObjective",
			patch: {
				mode: "CB",
				openBasket: document.objective.openBasket === team ? null : team,
			},
		},
	];
}

/** Whether the slot's token is on the map: placed and not hidden. */
export function isOnMap(document: PlanDocument, slot: SlotIndex) {
	const player = document.slots[slot];
	return Boolean(player?.position && !player.hidden);
}

/**
 * Down the map's left edge for team A and right edge for team B, in slot order from the top. The
 * maps run diagonally, so this is mostly beside the map, on the cutout's empty corners.
 */
function teamSidePosition(slot: SlotIndex, bounds: PlanGeometry.Box): Point {
	const indexInTeam = slot % SLOTS_PER_TEAM;
	const spacing = Math.min(
		PLACED_TOKEN_SPACING,
		bounds.height / SLOTS_PER_TEAM,
	);
	const inset = Math.min(TEAM_SIDE_INSET, bounds.width / 2);

	return [
		Math.round(
			teamOfSlot(slot) === 0
				? bounds.x + inset
				: bounds.x + bounds.width - inset,
		),
		Math.round(
			bounds.y +
				bounds.height / 2 +
				(indexInTeam - (SLOTS_PER_TEAM - 1) / 2) * spacing,
		),
	];
}

/** The arrow where it is drawn now, its ends no longer attached to pieces, its curve kept. */
function detachedArrow(
	document: PlanDocument,
	arrow: ArrowDrawing,
): ArrowDrawing {
	if (!arrow.fromPiece && !arrow.toPiece) return arrow;

	const path = PlanArrows.pathOf(document, arrow);
	const middle = PlanArrows.middleOf(document, arrow);
	const detached: ArrowDrawing = {
		...arrow,
		from: roundedPoint(path[0]),
		to: roundedPoint(path[path.length - 1]),
		fromPiece: undefined,
		toPiece: undefined,
	};
	if (!arrow.bend) return detached;

	return {
		...detached,
		bend: Math.round(PlanArrows.bendTowards(document, detached, middle)),
	};
}

function roundedPoint([x, y]: Point): Point {
	return [Math.round(x), Math.round(y)];
}

function clampedToMap(document: PlanDocument, point: Point): Point {
	return clampedToBox(PlanMap.boundsOfPlan(document), point);
}

/** Like {@link clampedToMap} but unrounded, so a token moved along by many small steps doesn't drift from what moves it. */
function keptInMap(document: PlanDocument, point: Point): Point {
	return keptInBox(PlanMap.boundsOfPlan(document), point);
}

function clampedToBox(bounds: PlanGeometry.Box, point: Point): Point {
	return roundedPoint(keptInBox(bounds, point));
}

function keptInBox(bounds: PlanGeometry.Box, [x, y]: Point): Point {
	return [
		Math.min(Math.max(x, bounds.x), bounds.x + bounds.width),
		Math.min(Math.max(y, bounds.y), bounds.y + bounds.height),
	];
}

/** The slot's thrown subs and specials brought back within the throw of their player moving to `position`. */
function thrownMarkersFollowing(
	document: PlanDocument,
	slot: SlotIndex,
	position: Point,
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player) return [];

	const moved: PlanDocument = {
		...document,
		slots: document.slots.map((other, index) =>
			index === slot ? { ...player, position, hidden: false } : other,
		),
	};
	return document.markers
		.filter((marker) => marker.owner === slot)
		.flatMap((marker): PlanOperation[] => {
			const landing = PlanReach.withinThrow(
				moved,
				slot,
				marker.position,
				marker.kind,
			);
			if (landing === marker.position) return [];

			return [
				{
					type: "updateMarker",
					id: marker.id,
					patch: { position: clampedToMap(moved, landing) },
				},
			];
		});
}

function removedMarkersOf(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	return document.markers
		.filter((marker) => marker.owner === slot)
		.map((marker): PlanOperation => ({ type: "removeMarker", id: marker.id }));
}

/** Drops the Rainmaker where the slot's token stands if they carry it, back where it starts if the token is off the map. */
function droppedRainmakerOf(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	if (rainmakerCarrier(document) !== slot) return [];

	const position = isOnMap(document, slot)
		? document.slots[slot]?.position
		: null;
	return [
		{
			type: "updateObjective",
			patch: { mode: "RM", rainmaker: position ? { position } : null },
		},
	];
}

/** The free seat beside the tower nearest to `near`, in the innermost ring with one free, see {@link TOWER_SEAT_RINGS}. */
function towerSeat(
	document: PlanDocument,
	slot: SlotIndex,
	[towerX, towerY]: Point,
	near: Point,
): Point {
	const others = document.slots.flatMap((player, index) =>
		index !== slot && player?.position && isOnMap(document, index as SlotIndex)
			? [player.position]
			: [],
	);
	const rings = TOWER_SEAT_RINGS.map(({ radius, seats }) =>
		R.range(0, seats).map((index) => {
			const angle = -Math.PI / 2 + (index / seats) * Math.PI * 2;
			return clampedToMap(document, [
				towerX + Math.cos(angle) * radius,
				towerY + Math.sin(angle) * radius,
			]);
		}),
	);
	const isFree = (seat: Point) =>
		others.every((other) => distanceBetween(seat, other) >= TOWER_SEAT_SPACING);
	const candidates =
		rings.map((ring) => ring.filter(isFree)).find((free) => free.length > 0) ??
		rings[0];

	return R.firstBy(candidates, (seat) => distanceBetween(seat, near))!;
}

function distanceBetween([ax, ay]: Point, [bx, by]: Point) {
	return Math.hypot(ax - bx, ay - by);
}

/** Gets the slot's player off the tower if they play it. */
function leftTowerOf(document: PlanDocument, slot: SlotIndex): PlanOperation[] {
	const { objective } = document;
	if (objective.mode !== "TC" || !objective.riders.includes(slot)) return [];

	return [
		{
			type: "updateObjective",
			patch: {
				mode: "TC",
				riders: objective.riders.filter((rider) => rider !== slot),
			},
		},
	];
}

function clearedInk(document: PlanDocument): PlanOperation[] {
	const cells: Array<[number, 0]> = [];
	for (const [index, cell] of document.ink.entries()) {
		if (cell !== 0) cells.push([index, 0]);
	}

	return cells.length > 0 ? [{ type: "setInk", cells }] : [];
}

/**
 * Around the token, starting towards the enemy's side, at the first step no marker of the player
 * sits near. `null` while the token is off the map.
 */
function nextMarkerPosition(
	document: PlanDocument,
	slot: SlotIndex,
): Point | null {
	const position = document.slots[slot]?.position;
	if (!position || !isOnMap(document, slot)) return null;

	const ownMarkers = document.markers.filter((marker) => marker.owner === slot);
	const towardsEnemy = teamOfSlot(slot) === 0 ? 0 : Math.PI;
	const spotAt = (step: number) => {
		const angle = towardsEnemy + step * MARKER_ANGLE_STEP;
		return clampedToMap(document, [
			position[0] + Math.cos(angle) * MARKER_DISTANCE,
			position[1] + Math.sin(angle) * MARKER_DISTANCE,
		]);
	};
	const isTaken = (spot: Point) =>
		ownMarkers.some(
			(marker) =>
				Math.hypot(marker.position[0] - spot[0], marker.position[1] - spot[1]) <
				MARKER_SPOT_RADIUS,
		);

	const freeStep = R.range(0, ownMarkers.length).find(
		(step) => !isTaken(spotAt(step)),
	);
	return spotAt(freeStep ?? ownMarkers.length);
}

function drawingOf(document: PlanDocument, id: string) {
	return document.drawings.find((drawing) => drawing.id === id);
}

function newMarker(marker: Omit<PlanMarker, "id">): PlanOperation {
	return { type: "addMarker", marker: { id: newId(), ...marker } };
}
