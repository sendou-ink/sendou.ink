/**
 * How far the players reach, as drawn on the map in their team's colour: the range circles of a
 * player whose range is shown, the blast of their thrown subs and what their special does. A
 * special thrown somewhere or aimed from the player (see {@link reachOf}) also shows, while its
 * player's range is shown, a dotted line to where it lands or is aimed: its marker, or the
 * player's aim (`PlanPlayer.specialAim`). What a placed special does around its marker (a blast,
 * a bubble, a cloud drifting on…) is always shown. Sizes come from the game's params at 0 AP of
 * Special Power Up, in game units drawn at the map's scale (`PlanMap.scaleOf`).
 */

import {
	specialWeaponParams,
	weaponParams,
} from "~/features/build-analyzer/core/utils";
import * as SpecialWeaponRange from "~/features/comp-analyzer/core/SpecialWeaponRange";
import type {
	MainWeaponId,
	SpecialWeaponId,
} from "~/modules/in-game-lists/types";
import {
	BIG_BUBBLER_ID,
	BOOYAH_BOMB_ID,
	CRAB_TANK_ID,
	INK_STORM_ID,
	INK_VAC_ID,
	INKJET_ID,
	REEF_SLIDER_ID,
	SPLATTERCOLOR_SCREEN_ID,
	SUPER_CHUMP_ID,
	TACTICOOLER_ID,
	TENTA_MISSILES_ID,
	TRIPLE_INKSTRIKE_ID,
	TRIZOOKA_ID,
	ULTRA_STAMP_ID,
	WAVE_BREAKER_ID,
	ZIPCASTER_ID,
} from "~/modules/in-game-lists/weapon-ids";
import {
	type PlanDocument,
	type PlanMarker,
	type PlanPlayer,
	type Point,
	type SlotIndex,
	teamOfSlot,
} from "./PlanDocument";
import * as PlanKit from "./PlanKit";
import * as PlanMap from "./PlanMap";

/** A marker this much (map coordinates) beyond the reach still counts as in it, for rounding. */
const REACH_TOLERANCE = 1;

/**
 * Specials thrown or put somewhere or used from the player towards a point, see {@link SpecialReach}.
 * Specials used where the player stands (Kraken Royale, Triple Splashdown) or whose reach has no
 * size in the params (Killer Wail 5.1's beam) are left out.
 */
const SPECIAL_REACHES: Partial<
	Record<SpecialWeaponId, () => SpecialReach | null>
> = {
	[TRIZOOKA_ID]: () =>
		aimed(TRIZOOKA_ID, "straight", projectileRange(TRIZOOKA_ID)),
	[ZIPCASTER_ID]: () => {
		const params = specialWeaponParams(ZIPCASTER_ID);
		const reach = aimed(ZIPCASTER_ID, "straight", params.Range_Radius, {
			minDistance: params.Reach_ThrowMinDistance,
		});
		if (
			!reach ||
			params.Reach_HookBlastRadius === undefined ||
			params.Reach_HookBlastShortRate === undefined ||
			params.Reach_HookBlastShortLength === undefined ||
			params.Reach_HookBlastFullLength === undefined
		) {
			return reach;
		}

		return {
			...reach,
			impacts: [
				{
					type: "growingBlast",
					radius: params.Reach_HookBlastRadius,
					shortRate: params.Reach_HookBlastShortRate,
					shortLength: params.Reach_HookBlastShortLength,
					fullLength: params.Reach_HookBlastFullLength,
				},
			],
		};
	},
	[INKJET_ID]: () =>
		aimed(INKJET_ID, "straight", specialWeaponParams(INKJET_ID).Range_Distance),
	[ULTRA_STAMP_ID]: () =>
		aimed(
			ULTRA_STAMP_ID,
			"arc",
			specialWeaponParams(ULTRA_STAMP_ID).Reach_ThrowDistance,
		),
	[CRAB_TANK_ID]: () =>
		aimed(CRAB_TANK_ID, "arc", projectileRange(CRAB_TANK_ID)),
	[REEF_SLIDER_ID]: () =>
		aimed(
			REEF_SLIDER_ID,
			"straight",
			specialWeaponParams(REEF_SLIDER_ID).Reach_TravelDistance,
		),
	[INK_VAC_ID]: () => {
		const params = specialWeaponParams(INK_VAC_ID);
		if (
			params.Reach_ConeLength === undefined ||
			params.Reach_ConeStartRadius === undefined ||
			params.Reach_ConeEndRadius === undefined
		) {
			return null;
		}

		return {
			target: "aim",
			line: null,
			minDistance: params.Reach_ConeLength,
			maxDistance: params.Reach_ConeLength,
			impacts: [
				{
					type: "cone",
					startRadius: params.Reach_ConeStartRadius,
					endRadius: params.Reach_ConeEndRadius,
				},
			],
		};
	},
	[BIG_BUBBLER_ID]: () => ({
		target: "player",
		line: null,
		minDistance: 0,
		maxDistance: 0,
		impacts: areaOf(BIG_BUBBLER_ID, "reach"),
	}),
	[TACTICOOLER_ID]: () =>
		thrown(TACTICOOLER_ID, areaOf(TACTICOOLER_ID, "reach")),
	[WAVE_BREAKER_ID]: () =>
		thrown(
			WAVE_BREAKER_ID,
			circle(specialWeaponParams(WAVE_BREAKER_ID).Range_Radius, "reach"),
		),
	[BOOYAH_BOMB_ID]: () => thrown(BOOYAH_BOMB_ID),
	[TRIPLE_INKSTRIKE_ID]: () => thrown(TRIPLE_INKSTRIKE_ID),
	[SUPER_CHUMP_ID]: () => {
		const params = specialWeaponParams(SUPER_CHUMP_ID);
		const blast = params.Range_BlastRadius ?? 0;
		if (
			params.Reach_SpreadSideRadius === undefined ||
			params.Reach_SpreadDepthRadius === undefined
		) {
			return null;
		}

		return thrown(
			SUPER_CHUMP_ID,
			[
				{
					type: "spread",
					sideRadius: params.Reach_SpreadSideRadius,
					depthRadius: params.Reach_SpreadDepthRadius,
					kind: "reach",
				},
				{
					type: "spread",
					sideRadius: params.Reach_SpreadSideRadius + blast,
					depthRadius: params.Reach_SpreadDepthRadius + blast,
					kind: "blast",
				},
			],
			{ withBlast: false },
		);
	},
	[INK_STORM_ID]: () => {
		const params = specialWeaponParams(INK_STORM_ID);
		if (
			params.Reach_DriftRadius === undefined ||
			params.Reach_DriftDistance === undefined
		) {
			return null;
		}

		return thrown(INK_STORM_ID, [
			{
				type: "drift",
				radius: params.Reach_DriftRadius,
				distance: params.Reach_DriftDistance,
			},
		]);
	},
	[SPLATTERCOLOR_SCREEN_ID]: () => {
		const params = specialWeaponParams(SPLATTERCOLOR_SCREEN_ID);
		if (
			params.Reach_WallHalfWidth === undefined ||
			params.Reach_WallDistance === undefined
		) {
			return null;
		}

		return thrown(SPLATTERCOLOR_SCREEN_ID, [
			{
				type: "wall",
				halfWidth: params.Reach_WallHalfWidth,
				distance: params.Reach_WallDistance,
			},
		]);
	},
	[TENTA_MISSILES_ID]: () => placed(areaOf(TENTA_MISSILES_ID, "blast")),
};

const reachCache = new Map<SpecialWeaponId, SpecialReach | null>();

/** How a special reaches away from its player, see {@link reachOf}. Distances in game units. */
interface SpecialReach {
	/**
	 * `marker` lands where the special's marker is (thrown or placed, see `PlanKit.isPlacedSpecial`),
	 * `aim` is used from the player towards their aim, `player` is where the player stands and goes
	 * along with their token.
	 */
	target: "marker" | "aim" | "player";
	/** The line drawn from the player to the target: a lob's arc, a straight shot or slide, or none. */
	line: "arc" | "straight" | null;
	/** Nearest the target can be from the player. */
	minDistance: number;
	/** Farthest the target can be from the player, `Infinity` when nothing limits it. */
	maxDistance: number;
	/** What the special does at its target. */
	impacts: ReachImpact[];
}

/** What a special does at its target, sizes in game units. */
type ReachImpact =
	/** `reach` an area it covers (a bubble, the waves), `blast` an explosion. */
	| { type: "circle"; radius: number; kind: "reach" | "blast" }
	/** A cloud of `radius` drifting on `distance` in the direction it was thrown. */
	| { type: "drift"; radius: number; distance: number }
	/** A wall `halfWidth` to each side, across the direction it was thrown, moving on `distance`. */
	| { type: "wall"; halfWidth: number; distance: number }
	/** A cone from the player to the target, widening from `startRadius` to `endRadius`. */
	| { type: "cone"; startRadius: number; endRadius: number }
	/**
	 * A blast at the target, `shortRate` of `radius` while the target is up to `shortLength` from
	 * the player, growing to the full `radius` at `fullLength`.
	 */
	| {
			type: "growingBlast";
			radius: number;
			shortRate: number;
			shortLength: number;
			fullLength: number;
	  }
	/** An ellipse `sideRadius` across the direction it was thrown and `depthRadius` along it. */
	| {
			type: "spread";
			sideRadius: number;
			depthRadius: number;
			kind: "reach" | "blast";
	  };

/** Nearest and farthest something can be thrown from its player, in game units. */
type ThrowDistances = Pick<SpecialReach, "minDistance" | "maxDistance">;

/** A shape to draw, in map coordinates. */
type ReachShape =
	| { type: "circle"; center: Point; radius: number; kind: "reach" | "blast" }
	/** A dotted line, bent like a lob's arc when `isArc`. */
	| { type: "line"; from: Point; to: Point; isArc: boolean }
	/** A circle of `radius` swept from `from` to `to`. */
	| { type: "sweep"; from: Point; to: Point; radius: number }
	/** A wall across the direction from `from` to `to`, at `from` moving on to `to`. */
	| { type: "wall"; from: Point; to: Point; halfWidth: number }
	| {
			type: "cone";
			from: Point;
			to: Point;
			startRadius: number;
			endRadius: number;
	  }
	/** An ellipse around `center`, `sideRadius` across the direction from `from` and `depthRadius` along it. */
	| {
			type: "ellipse";
			from: Point;
			center: Point;
			sideRadius: number;
			depthRadius: number;
			kind: "reach" | "blast";
	  };

/** A shape and the colour of the team it belongs to. */
export type TeamShape = ReachShape & { color: string };

/**
 * How a special reaches away from its player: where its target is, the line to it, how far it can
 * be and what the special does there. `null` for a special used where the player stands, or
 * whose params lack what's needed.
 * @internal
 */
export function reachOf(specialWeaponId: SpecialWeaponId): SpecialReach | null {
	if (!reachCache.has(specialWeaponId)) {
		reachCache.set(
			specialWeaponId,
			SPECIAL_REACHES[specialWeaponId]?.() ?? null,
		);
	}

	return reachCache.get(specialWeaponId)!;
}

/**
 * Where the special of the slot's player is aimed, for a special used from the player towards a
 * point while it's in use and the token is on the map: their aim kept within the special's reach,
 * or the farthest it reaches straight towards the enemy's side. `null` otherwise.
 */
export function aimTargetOf(
	document: PlanDocument,
	slot: SlotIndex,
): Point | null {
	const aiming = aimingPlayer(document, slot);
	if (!aiming) return null;

	const { reach, position, player } = aiming;
	const scale = scaleOf(document);
	const [unitX, unitY] = towardsEnemy(slot);
	const offset = player.specialAim ?? [
		unitX * reach.maxDistance * scale,
		unitY * reach.maxDistance * scale,
	];

	return withinReach(
		reach,
		scale,
		position,
		[position[0] + offset[0], position[1] + offset[1]],
		slot,
	);
}

/**
 * The aim of the slot's player (see `PlanPlayer.specialAim`) for pointing their special at
 * `point`, kept within the special's reach. `null` when the player isn't aiming a special.
 */
export function aimTowards(
	document: PlanDocument,
	slot: SlotIndex,
	point: Point,
): Point | null {
	const aiming = aimingPlayer(document, slot);
	if (!aiming) return null;

	const { reach, position } = aiming;
	const target = withinReach(reach, scaleOf(document), position, point, slot);

	return [target[0] - position[0], target[1] - position[1]];
}

/**
 * `point` moved to where the sub or special (`kind`) of the slot's player can be thrown from their
 * token: no nearer and no farther than it flies. The same point when it already is, for a sub or
 * special that isn't thrown or while the token is off the map.
 */
export function withinThrow(
	document: PlanDocument,
	slot: SlotIndex,
	point: Point,
	kind: PlanMarker["kind"],
): Point {
	const player = document.slots[slot];
	const position = player ? positionOnMap(player) : null;
	const reach = player ? throwOf(player.weaponId, kind) : null;
	if (!position || !reach) return point;

	const scale = scaleOf(document);
	if (isWithinReach(reach, scale, position, point)) return point;

	return withinReach(reach, scale, position, point, slot);
}

/**
 * Everything of how far the players reach to draw on `document`, in map coordinates: the circles
 * of the players whose range is shown (the reach of the special while in it), the blasts of their
 * thrown subs, the lines to their specials' targets and what every special in use does at its
 * target.
 */
export function shapesOf(document: PlanDocument): TeamShape[] {
	const scale = scaleOf(document);
	const shapes: TeamShape[] = [];
	const add = (slot: SlotIndex, added: ReachShape[]) => {
		const color = document.teams[teamOfSlot(slot)].color;
		for (const shape of added) shapes.push({ ...shape, color });
	};

	for (const [index, player] of document.slots.entries()) {
		const slot = index as SlotIndex;
		const position = player ? positionOnMap(player) : null;
		if (!player || !position || player.status === "dead") continue;

		const reach = player.specialActive
			? reachOf(PlanKit.specialOf(player.weaponId))
			: null;
		if (reach?.target === "player") {
			add(slot, targetShapes(reach, scale, position, position));
		}
		if (!player.radiusShown) continue;
		if (!reach) {
			add(
				slot,
				PlanKit.rangesOfPlayer(player).map((range) =>
					circleShape(position, range.radius * scale, range.kind),
				),
			);
			continue;
		}

		if (reach.line && Number.isFinite(reach.maxDistance)) {
			add(slot, [circleShape(position, reach.maxDistance * scale, "reach")]);
		}
		const target = aimTargetOf(document, slot);
		if (target) add(slot, targetShapes(reach, scale, position, target));
	}

	for (const marker of document.markers) {
		const owner = document.slots[marker.owner];
		if (!owner) continue;

		if (marker.kind === "sub") {
			if (!owner.radiusShown) continue;
			add(
				marker.owner,
				PlanKit.rangesOfSub(owner).map((range) =>
					circleShape(marker.position, range.radius * scale, range.kind),
				),
			);
			continue;
		}

		const reach = reachOf(PlanKit.specialOf(owner.weaponId));
		if (reach?.target !== "marker") continue;

		const thrower = owner.status === "dead" ? null : positionOnMap(owner);
		const isLineShown =
			owner.radiusShown &&
			thrower !== null &&
			isWithinReach(reach, scale, thrower, marker.position);
		add(
			marker.owner,
			targetShapes(
				reach,
				scale,
				thrower ?? behindFromEnemy(marker.position, marker.owner),
				marker.position,
			).filter((shape) => shape.type !== "line" || isLineShown),
		);
	}

	return shapes;
}

function throwOf(weaponId: MainWeaponId, kind: PlanMarker["kind"]) {
	if (kind === "sub") {
		const distance =
			weaponParams().subWeapons[PlanKit.subOf(weaponId)].Reach_ThrowDistance;

		return distance === undefined
			? null
			: { minDistance: 0, maxDistance: distance };
	}

	const reach = reachOf(PlanKit.specialOf(weaponId));

	return reach?.target === "marker" && reach.line ? reach : null;
}

function aimingPlayer(document: PlanDocument, slot: SlotIndex) {
	const player = document.slots[slot];
	const position = player ? positionOnMap(player) : null;
	if (!player?.specialActive || !position) return null;

	const reach = reachOf(PlanKit.specialOf(player.weaponId));
	if (reach?.target !== "aim") return null;

	return { player, position, reach };
}

function scaleOf(document: PlanDocument) {
	return PlanMap.scaleOf(PlanMap.keyOfPlan(document));
}

function withinReach(
	reach: ThrowDistances,
	scale: number,
	origin: Point,
	point: Point,
	slot: SlotIndex,
): Point {
	const dx = point[0] - origin[0];
	const dy = point[1] - origin[1];
	const distance = Math.hypot(dx, dy);
	const [unitX, unitY] =
		distance > 0 ? [dx / distance, dy / distance] : towardsEnemy(slot);
	const clamped = Math.min(
		Math.max(distance, reach.minDistance * scale),
		reach.maxDistance * scale,
	);

	return [origin[0] + unitX * clamped, origin[1] + unitY * clamped];
}

function isWithinReach(
	reach: ThrowDistances,
	scale: number,
	origin: Point,
	point: Point,
) {
	const distance = Math.hypot(point[0] - origin[0], point[1] - origin[1]);

	return (
		distance >= reach.minDistance * scale - REACH_TOLERANCE &&
		distance <= reach.maxDistance * scale + REACH_TOLERANCE
	);
}

function targetShapes(
	reach: SpecialReach,
	scale: number,
	origin: Point,
	target: Point,
): ReachShape[] {
	const dx = target[0] - origin[0];
	const dy = target[1] - origin[1];
	const length = Math.hypot(dx, dy);
	const [unitX, unitY] = length > 0 ? [dx / length, dy / length] : [1, 0];
	const ahead = (distance: number): Point => [
		target[0] + unitX * distance * scale,
		target[1] + unitY * distance * scale,
	];

	const shapes: ReachShape[] = reach.line
		? [{ type: "line", from: origin, to: target, isArc: reach.line === "arc" }]
		: [];
	for (const impact of reach.impacts) {
		switch (impact.type) {
			case "circle":
				shapes.push(circleShape(target, impact.radius * scale, impact.kind));
				break;
			case "drift":
				shapes.push({
					type: "sweep",
					from: target,
					to: ahead(impact.distance),
					radius: impact.radius * scale,
				});
				break;
			case "wall":
				shapes.push({
					type: "wall",
					from: target,
					to: ahead(impact.distance),
					halfWidth: impact.halfWidth * scale,
				});
				break;
			case "cone":
				shapes.push({
					type: "cone",
					from: origin,
					to: target,
					startRadius: impact.startRadius * scale,
					endRadius: impact.endRadius * scale,
				});
				break;
			case "growingBlast": {
				const grown = Math.min(
					Math.max(
						(length / scale - impact.shortLength) /
							(impact.fullLength - impact.shortLength),
						0,
					),
					1,
				);
				const rate = impact.shortRate + (1 - impact.shortRate) * grown;
				shapes.push(circleShape(target, impact.radius * rate * scale, "blast"));
				break;
			}
			case "spread":
				shapes.push({
					type: "ellipse",
					from: origin,
					center: target,
					sideRadius: impact.sideRadius * scale,
					depthRadius: impact.depthRadius * scale,
					kind: impact.kind,
				});
				break;
		}
	}

	return shapes;
}

function circleShape(
	center: Point,
	radius: number,
	kind: "reach" | "blast",
): ReachShape {
	return { type: "circle", center, radius, kind };
}

function positionOnMap(player: PlanPlayer) {
	return player.position && !player.hidden ? player.position : null;
}

function towardsEnemy(slot: SlotIndex): Point {
	return teamOfSlot(slot) === 0 ? [1, 0] : [-1, 0];
}

/** A point behind `point` as seen from the enemy's side, the direction a special whose thrower is off the map goes on in. */
function behindFromEnemy(point: Point, slot: SlotIndex): Point {
	const [unitX, unitY] = towardsEnemy(slot);

	return [point[0] - unitX, point[1] - unitY];
}

function aimed(
	specialWeaponId: SpecialWeaponId,
	line: "arc" | "straight",
	maxDistance: number | undefined,
	{ minDistance = 0 }: { minDistance?: number } = {},
): SpecialReach | null {
	if (maxDistance === undefined) return null;

	return {
		target: "aim",
		line,
		minDistance,
		maxDistance,
		impacts: blastOf(specialWeaponId),
	};
}

function thrown(
	specialWeaponId: SpecialWeaponId,
	impacts: ReachImpact[] = [],
	{ withBlast = true }: { withBlast?: boolean } = {},
): SpecialReach | null {
	const params = specialWeaponParams(specialWeaponId);
	if (params.Reach_ThrowDistance === undefined) return null;

	return {
		target: "marker",
		line: "arc",
		minDistance: params.Reach_ThrowMinDistance ?? 0,
		maxDistance: params.Reach_ThrowDistance,
		impacts: [...impacts, ...(withBlast ? blastOf(specialWeaponId) : [])],
	};
}

function placed(impacts: ReachImpact[]): SpecialReach {
	return {
		target: "marker",
		line: null,
		minDistance: 0,
		maxDistance: Number.POSITIVE_INFINITY,
		impacts,
	};
}

function areaOf(
	specialWeaponId: SpecialWeaponId,
	kind: "reach" | "blast",
): ReachImpact[] {
	return circle(specialWeaponParams(specialWeaponId).Reach_AreaRadius, kind);
}

function blastOf(specialWeaponId: SpecialWeaponId): ReachImpact[] {
	return circle(
		specialWeaponParams(specialWeaponId).Range_BlastRadius,
		"blast",
	);
}

function circle(
	radius: number | undefined,
	kind: "reach" | "blast",
): ReachImpact[] {
	return radius ? [{ type: "circle", radius, kind }] : [];
}

function projectileRange(specialWeaponId: SpecialWeaponId) {
	const range = SpecialWeaponRange.ofSpecial(specialWeaponId);

	return range?.rangeType === "projectile" ? range.range : undefined;
}
