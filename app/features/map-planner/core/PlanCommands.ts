// User actions expressed as the operations they apply, often on more than one
// object. Applied together through the editor they are one undo step.

import * as R from "remeda";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import {
	DRAWING_TEXT_MAX_LENGTH,
	type DrawingSize,
	emptyObjective,
	type InkCell,
	type MapVariant,
	newId,
	newPlayer,
	type PlanDocument,
	type PlanDrawing,
	type PlanMarker,
	type PlayerStatus,
	type Point,
	SLOTS_PER_TEAM,
	type SlotIndex,
	TEXT_SCALE_LIMITS,
	type TeamIndex,
	teamOfSlot,
} from "./PlanDocument";
import * as PlanGeometry from "./PlanGeometry";
import * as PlanKit from "./PlanKit";
import * as PlanMap from "./PlanMap";
import type { PlanOperation } from "./PlanOperation";

/** Distance from the map's left (team A) or right (team B) edge of tokens placed without a position. */
const TEAM_SIDE_INSET = 60;
/** Most vertical distance between the tokens of one team placed without a position. */
const PLACED_TOKEN_SPACING = 140;
/** How far from its player's token a new marker lands. */
const MARKER_DISTANCE = 70;
/** Angle between the markers of one player, so a new one doesn't land on the last. */
const MARKER_ANGLE_STEP = Math.PI / 5;

/**
 * Moves the plan to another map, or another layout of the same stage. The players stay in their
 * slots with their tokens back on their team's side (hidden ones staying hidden), and everything
 * drawn on the old map goes: markers, drawings, ink and the objective's state. Nothing when the
 * map doesn't change.
 */
export function switchMap(
	document: PlanDocument,
	{ stageId, variant }: { stageId: StageId; variant?: MapVariant },
): PlanOperation[] {
	const nextVariant =
		variant && PlanMap.variantsOfStage(stageId).includes(variant)
			? variant
			: undefined;
	if (document.stageId === stageId && document.variant === nextVariant) {
		return [];
	}
	const nextBounds = PlanMap.boundsOf(
		PlanMap.keyOf({
			stageId,
			mode: document.objective.mode,
			variant: nextVariant,
		}),
	);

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

/** Switches the mode, which resets the objective's state and nothing else. Nothing when the mode is the same. */
export function switchMode(
	document: PlanDocument,
	mode: ModeShort,
): PlanOperation[] {
	if (document.objective.mode === mode) return [];

	return [{ type: "setObjective", objective: emptyObjective(mode) }];
}

/**
 * Turns the plan into `next`, e.g. one opened from a file or a link, so that undo brings the
 * plan from before back. Nothing when they are the same.
 */
export function replacePlan(
	document: PlanDocument,
	next: PlanDocument,
): PlanOperation[] {
	if (R.isDeepEqual(document, next)) return [];

	const changedInk = next.ink.flatMap(
		(value, index): Array<[number, InkCell]> =>
			document.ink[index] === value ? [] : [[index, value]],
	);

	return [
		{
			type: "updateBoard",
			patch: { stageId: next.stageId, variant: next.variant },
		},
		...next.teams.map(
			(team, index): PlanOperation => ({
				type: "updateTeam",
				team: index as TeamIndex,
				patch: { color: team.color },
			}),
		),
		...next.slots.flatMap((player, index): PlanOperation[] =>
			R.isDeepEqual(player, document.slots[index])
				? []
				: [{ type: "setPlayer", slot: index as SlotIndex, player }],
		),
		...document.markers.map(
			(marker): PlanOperation => ({ type: "removeMarker", id: marker.id }),
		),
		...next.markers.map(
			(marker): PlanOperation => ({ type: "addMarker", marker }),
		),
		...document.drawings.map(
			(drawing): PlanOperation => ({ type: "removeDrawing", id: drawing.id }),
		),
		...next.drawings.map(
			(drawing): PlanOperation => ({ type: "addDrawing", drawing }),
		),
		...(changedInk.length > 0
			? [{ type: "setInk", cells: changedInk } satisfies PlanOperation]
			: []),
		...(R.isDeepEqual(document.objective, next.objective)
			? []
			: [{ type: "setObjective", objective: next.objective } as PlanOperation]),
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

/** Empties the slot, taking the token and everything it threw or placed off the map. */
export function emptySlot(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	if (!document.slots[slot]) return [];

	return [
		...removedMarkersOf(document, slot),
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

	if (position) {
		return [
			{
				type: "updatePlayer",
				slot,
				patch: { position: clampedToMap(document, position), hidden: false },
			},
		];
	}
	if (player.position && !player.hidden) return [];

	return [
		{
			type: "updatePlayer",
			slot,
			patch: {
				position:
					player.position ??
					teamSidePosition(slot, PlanMap.boundsOfPlan(document)),
				hidden: false,
			},
		},
	];
}

/**
 * Puts the player in `status`. Any status but normal ends the special, the special's marker
 * staying where it was placed. Nothing when it already is.
 */
export function setStatus(
	document: PlanDocument,
	slot: SlotIndex,
	status: PlayerStatus,
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player || player.status === status) return [];

	return [
		{
			type: "updatePlayer",
			slot,
			patch:
				status === "normal" ? { status } : { status, specialActive: false },
		},
	];
}

/**
 * Starts or ends the player's special. Starting it brings the player back to normal status and,
 * for a special placed away from the player (see `PlanKit.isPlacedSpecial`), drops its marker
 * next to the token. Ending it takes that marker off the map.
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

	const markerPosition = nextMarkerPosition(document, slot);
	const dropsMarker =
		PlanKit.isPlacedSpecial(PlanKit.specialOf(player.weaponId)) &&
		specialMarkers.length === 0 &&
		markerPosition;

	return [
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

/** Drops a marker of the player's sub next to the token. Nothing while the token is off the map. */
export function throwSub(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	const position = nextMarkerPosition(document, slot);
	if (!position) return [];

	return [newMarker({ kind: "sub", owner: slot, position })];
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
 * Takes the token off the map, the slot keeping everything else, or puts a token that is off
 * the map back on it (see {@link placePlayer}).
 */
export function toggleHidden(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	const player = document.slots[slot];
	if (!player) return [];
	if (!isOnMap(document, slot)) return placePlayer(document, slot);

	return [{ type: "updatePlayer", slot, patch: { hidden: true } }];
}

/** Moves a marker to `position`, clamped to the map. */
export function moveMarker(
	document: PlanDocument,
	id: string,
	position: Point,
): PlanOperation[] {
	if (!document.markers.some((marker) => marker.id === id)) return [];

	return [
		{
			type: "updateMarker",
			id,
			patch: { position: clampedToMap(document, position) },
		},
	];
}

/**
 * Moves drawings by `delta` from where they were in `originals` (e.g. at the start of a drag),
 * the same delta for all so they keep their arrangement, shortened so that none of them leaves
 * the map.
 */
export function moveDrawings(
	document: PlanDocument,
	originals: PlanDrawing[],
	delta: Point,
): PlanOperation[] {
	const [dx, dy] = PlanGeometry.deltaKeepingInBox(
		originals.flatMap(PlanGeometry.anchorsOf),
		delta,
		PlanMap.boundsOfPlan(document),
	);

	return originals.map((original): PlanOperation => {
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
			default:
				return {
					type: "updateDrawing",
					id: moved.id,
					patch: { from: moved.from, to: moved.to },
				};
		}
	});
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

/** Gives the drawings of `ids` a colour or size, leaving out those already having it. */
export function styleDrawings(
	document: PlanDocument,
	ids: string[],
	style: { color?: string; size?: DrawingSize },
): PlanOperation[] {
	return document.drawings.flatMap((drawing): PlanOperation[] => {
		if (!ids.includes(drawing.id)) return [];

		const patch = {
			...(style.color && style.color !== drawing.color
				? { color: style.color }
				: {}),
			...(style.size && style.size !== drawing.size
				? { size: style.size }
				: {}),
		};
		if (Object.keys(patch).length === 0) return [];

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

/** Spans a rectangle or an ellipse over `box`, kept on the map. */
export function resizeShape(
	document: PlanDocument,
	id: string,
	box: PlanGeometry.Box,
): PlanOperation[] {
	const drawing = drawingOf(document, id);
	if (drawing?.type !== "rectangle" && drawing?.type !== "ellipse") return [];

	return [
		{
			type: "updateDrawing",
			id,
			patch: {
				from: clampedToMap(document, [box.x, box.y]),
				to: clampedToMap(document, [box.x + box.width, box.y + box.height]),
			},
		},
	];
}

/** Moves a text drawing's top left corner to `position` and resizes it by `scale`, within {@link TEXT_SCALE_LIMITS}. */
export function scaleText(
	document: PlanDocument,
	id: string,
	{ position, scale }: { position: Point; scale: number },
): PlanOperation[] {
	const drawing = drawingOf(document, id);
	if (drawing?.type !== "text") return [];

	return [
		{
			type: "updateDrawing",
			id,
			patch: {
				position: clampedToMap(document, position),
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

function clampedToMap(document: PlanDocument, [x, y]: Point): Point {
	const bounds = PlanMap.boundsOfPlan(document);

	return [
		Math.round(Math.min(Math.max(x, bounds.x), bounds.x + bounds.width)),
		Math.round(Math.min(Math.max(y, bounds.y), bounds.y + bounds.height)),
	];
}

function removedMarkersOf(
	document: PlanDocument,
	slot: SlotIndex,
): PlanOperation[] {
	return document.markers
		.filter((marker) => marker.owner === slot)
		.map((marker): PlanOperation => ({ type: "removeMarker", id: marker.id }));
}

function clearedInk(document: PlanDocument): PlanOperation[] {
	const cells: Array<[number, 0]> = [];
	for (const [index, cell] of document.ink.entries()) {
		if (cell !== 0) cells.push([index, 0]);
	}

	return cells.length > 0 ? [{ type: "setInk", cells }] : [];
}

/**
 * Around the token, starting towards the enemy's side and turning a step further for every
 * marker the player already has. `null` while the token is off the map.
 */
function nextMarkerPosition(
	document: PlanDocument,
	slot: SlotIndex,
): Point | null {
	const position = document.slots[slot]?.position;
	if (!position || !isOnMap(document, slot)) return null;

	const markerCount = document.markers.filter(
		(marker) => marker.owner === slot,
	).length;
	const towardsEnemy = teamOfSlot(slot) === 0 ? 0 : Math.PI;
	const angle = towardsEnemy + markerCount * MARKER_ANGLE_STEP;

	return clampedToMap(document, [
		position[0] + Math.cos(angle) * MARKER_DISTANCE,
		position[1] + Math.sin(angle) * MARKER_DISTANCE,
	]);
}

function drawingOf(document: PlanDocument, id: string) {
	return document.drawings.find((drawing) => drawing.id === id);
}

function newMarker(marker: Omit<PlanMarker, "id">): PlanOperation {
	return { type: "addMarker", marker: { id: newId(), ...marker } };
}
