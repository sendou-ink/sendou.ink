/**
 * What stands on a map besides the stage, as shapes to draw over the map. What the game's minimap
 * shows: the spawners the teams start from, the Rainmaker's checkpoints and goals and the Clam
 * Blitz baskets. And what it leaves out: the sponges grown to their full size, the inflatable
 * bunkers and the ink rails. A map's data file lists them as world positions (`marks`); here each
 * becomes what is drawn of it, in the map's own view: an icon of one size for a spawner, a line
 * for a rail, small solids at the stage's scale for the rest, a ring around what a team has to
 * reach. A sponge and a rail of a team are the same colour and often touch, so a sponge's faces
 * are edged and a rail is cased in a dark line. The game's solids are rebuilt from screenshots, its own being neither the actors' stored
 * models nor their collision; a sponge's and a bunker's come with the map's data.
 */

import * as MapProjection from "./MapProjection";
import type { Point, TeamIndex } from "./PlanDocument";
import type { MapMark } from "./PlanMap";

type WorldPoint = MapProjection.WorldPoint;

/**
 * The colour of a shape: a team's colour darkened (`shade` below 1) or lightened towards white
 * (above 1), nobody's purple the same way for team `null`, or a grey from 0 to 255.
 */
export type MarkTone =
	| { team: TeamIndex | null; shade: number }
	| { grey: number };

/** One piece of a mark in map coordinates, see {@link shapesOf}. */
export type MarkShape =
	| {
			type: "polygon";
			points: Point[];
			tone: MarkTone;
			/** A line around it, `width` map pixels wide. */
			edge?: { width: number; tone: MarkTone };
	  }
	| { type: "disc"; centre: Point; radius: number; tone: MarkTone }
	| {
			type: "ring";
			centre: Point;
			radius: number;
			width: number;
			tone: MarkTone;
	  }
	/** A line through the points with round ends. */
	| { type: "line"; points: Point[]; width: number; tone: MarkTone }
	/** The spawner's picture (`../spawner.png`), turned by `turn` radians, over a square of `radius` around the centre. */
	| { type: "spawner"; centre: Point; radius: number; turn: number };

/**
 * The spawner's icon is the same size on every map, in map pixels: the picture's half width, the
 * plate under it that shows the team's colour, and the ring.
 */
const SPAWNER = { radius: 23.25, plateRadius: 20, plateShade: 0.8 };
const SPAWNER_RING = { radius: 32.3, width: 2.6, shade: 0.92 };
/** The ring around a checkpoint or a basket, in world units. */
const REACH_RING = { radius: 5.05, width: 0.36, shade: 1.3 };
/** How far above the mark its ring's centre is, in world units. */
const RING_HEIGHTS: Partial<Record<MapMark["kind"], number>> = {
	checkpoint: 1,
	basket: 4,
};
/**
 * A checkpoint, open for the Rainmaker: a dark foot and an eight-sided collar in the team's colour
 * around the hole, the colour running down the foot in teeth (reaching `teeth.corner` up from the
 * ground at the foot's corners, `teeth.middle` between them). Outlines are radius and height.
 */
const CHECKPOINT = {
	foot: [
		[2.95, 0],
		[2.25, 1.2],
	],
	collar: [
		[2.25, 1.2],
		[2.1, 3],
	],
	holeRadius: 0.55,
	teeth: { corner: 0.8, middle: 1.1 },
	footGrey: 22,
	holeGrey: 18,
	clearedGreys: [84, 132],
} as const;
/** A goal: a low grey foot. */
const GOAL = {
	foot: [
		[2.9, 0],
		[1.95, 1.2],
	],
	topGrey: 204,
	sideGreys: [146, 168],
} as const;
const SOLID_SIDES = 8;
/**
 * A basket shows as a ball above its actor, dark with patches in the team's colour: around
 * `patches`, `patchAngle` degrees wide. The patches are made up, the game's are ink. An open one
 * has lost the ball, its barrier: what is left is the basket's `open` rim around a dark hole.
 */
const BASKET = {
	radius: 3.55,
	height: 4,
	segments: 40,
	rings: 20,
	patches: [
		[1, 1, 1],
		[1, -1, -1],
		[-1, 1, -1],
		[-1, -1, 1],
	],
	patchAngle: 42,
	darkGrey: 64,
	open: { radius: 1.75, rimWidth: 0.7, rimShade: 1.15, holeGrey: 26 },
} as const;
/** The colour of what is nobody's, the game's for a zone no team has. */
const NEUTRAL_COLOUR = "#c44abe";
/** A bunker: its sides in nobody's colour under a dark top. */
const BUNKER_TOP_GREY = 58;
/** The line around each face of a sponge, in map pixels. */
const SPONGE_EDGE = { width: 1.2, shade: 0.38 };
/**
 * An ink rail: a line with a dot at each end, the head's with a light middle, all a bit lighter
 * than the team's colour inside a dark casing. Sizes in map pixels, the same on every map.
 */
const RAIL = {
	width: 3,
	endRadius: 5,
	headMiddleRadius: 2.4,
	headGrey: 250,
	shade: 1.2,
	casingWidth: 1.4,
	casingShade: 0.3,
};
/** Where the light comes from as the viewer sees it: x to the right, y up out of the stage, z down the map. */
const LIGHT = normalized([-0.25, 0.9, 0.35]);

/** A flat piece of a solid in the mark's own space, its corners in order. */
interface Face {
	corners: WorldPoint[];
	tone: (light: number) => MarkTone;
	/** Drawn right after the face it lies on. */
	isOverlay?: boolean;
}

/**
 * What plans know each mark's checkpoint by, `null` for the marks that are none: the team it
 * belongs to and its place among that team's checkpoints, `1-0` being team B's first.
 */
export function checkpointIds(marks: MapMark[]) {
	const counts = [0, 0];
	return marks.map((mark) =>
		mark.kind === "checkpoint" && mark.team !== null
			? `${mark.team}-${counts[mark.team]++}`
			: null,
	);
}

/**
 * Whether a team's Rainmaker checkpoints are cleared: breaking one opens them all, so any of the
 * team's ids among the cleared ones says so.
 */
export function hasClearedCheckpoint(
	clearedCheckpoints: readonly string[],
	team: TeamIndex | null,
) {
	return clearedCheckpoints.some((id) => id.startsWith(`${team}-`));
}

/** The middle and the radius of the ring around a checkpoint or a basket, in map pixels: where it can be pressed. */
export function reachOf(
	mark: MapMark,
	projection: MapProjection.Projection,
): { centre: Point; radius: number } {
	return {
		centre: MapProjection.toRender(projection, [
			mark.at[0],
			mark.at[1] + (RING_HEIGHTS[mark.kind] ?? 0),
			mark.at[2],
		]),
		radius: REACH_RING.radius * projection.scale,
	};
}

/**
 * The circle around what is drawn of a mark, in map pixels: what is written under it can't be
 * read. The ring around a checkpoint or a basket is left out, most of what is inside it shows.
 */
export function coverOf(
	mark: MapMark,
	projection: MapProjection.Projection,
): { centre: Point; radius: number } {
	// each shape as points with how far around them it reaches
	const pieces = shapesOf(mark, projection).flatMap((shape) => {
		if (shape.type === "polygon" || shape.type === "line") {
			const reach = shape.type === "line" ? shape.width / 2 : 0;
			return shape.points.map((point) => ({ point, reach }));
		}
		if (shape.type === "ring") {
			return mark.kind === "spawn"
				? [{ point: shape.centre, reach: shape.radius + shape.width / 2 }]
				: [];
		}
		return [{ point: shape.centre, reach: shape.radius }];
	});
	const sides = ([0, 1] as const).map((axis) => ({
		low: Math.min(...pieces.map(({ point, reach }) => point[axis] - reach)),
		high: Math.max(...pieces.map(({ point, reach }) => point[axis] + reach)),
	}));
	const centre: Point = [
		(sides[0].low + sides[0].high) / 2,
		(sides[1].low + sides[1].high) / 2,
	];

	return {
		centre,
		radius: Math.max(
			...pieces.map(
				({ point, reach }) =>
					Math.hypot(point[0] - centre[0], point[1] - centre[1]) + reach,
			),
		),
	};
}

/**
 * The shapes of a mark on a map with the projection, in the order to draw them. A cleared
 * checkpoint is shut and grey, without its ring. An open basket is without its ball.
 */
export function shapesOf(
	mark: MapMark,
	projection: MapProjection.Projection,
	{
		isCleared = false,
		isOpen = false,
	}: { isCleared?: boolean; isOpen?: boolean } = {},
): MarkShape[] {
	const centre = MapProjection.toRender(projection, mark.at);
	const team = mark.team;
	const lit = (light: number): MarkTone => ({
		team,
		shade: 0.6 + 0.45 * light,
	});

	switch (mark.kind) {
		case "spawn":
			return [
				{
					type: "ring",
					centre,
					radius: SPAWNER_RING.radius,
					width: SPAWNER_RING.width,
					tone: { team, shade: SPAWNER_RING.shade },
				},
				{
					type: "disc",
					centre,
					radius: SPAWNER.plateRadius,
					tone: { team, shade: SPAWNER.plateShade },
				},
				{
					type: "spawner",
					centre,
					radius: SPAWNER.radius,
					// the picture's x axis is the spawner's own, which the map's view turns along with the stage
					turn: -mark.yaw - (projection.yaw * Math.PI) / 180,
				},
			];
		case "checkpoint":
			return isCleared
				? solidShapes(clearedCheckpointFaces(), mark, mark.at, projection)
				: [
						...solidShapes(checkpointFaces(team), mark, mark.at, projection),
						ringShape(mark, projection),
					];
		case "goal":
			return solidShapes(goalFaces(), mark, mark.at, projection);
		case "basket":
			if (isOpen) {
				const hoop = {
					centre: reachOf(mark, projection).centre,
					radius: BASKET.open.radius * projection.scale,
				};
				return [
					{ type: "disc", ...hoop, tone: { grey: BASKET.open.holeGrey } },
					{
						type: "ring",
						...hoop,
						width: BASKET.open.rimWidth * projection.scale,
						tone: { team, shade: BASKET.open.rimShade },
					},
					ringShape(mark, projection),
				];
			}

			return [
				...solidShapes(
					ballFaces(team),
					mark,
					[mark.at[0], mark.at[1] + BASKET.height, mark.at[2]],
					projection,
				),
				ringShape(mark, projection),
			];
		case "sponge":
			return mark.solid
				? solidShapes(
						prismFaces(mark.solid, lit, lit),
						mark,
						mark.at,
						projection,
					).map((shape) => ({
						...shape,
						edge: {
							width: SPONGE_EDGE.width,
							tone: { team, shade: SPONGE_EDGE.shade },
						},
					}))
				: [];
		case "bunker":
			return mark.solid
				? solidShapes(
						prismFaces(mark.solid, lit, () => ({ grey: BUNKER_TOP_GREY })),
						mark,
						mark.at,
						projection,
					)
				: [];
		case "rail": {
			const points = [mark.at, ...(mark.path ?? [])].map((point) =>
				MapProjection.toRender(projection, point),
			);
			const ends = [points[0], points[points.length - 1]];
			/** The line and its end dots, `wider` map pixels wider all around. */
			const drawn = (tone: MarkTone, wider: number): MarkShape[] => [
				{ type: "line", points, width: RAIL.width + wider * 2, tone },
				...ends.map(
					(end): MarkShape => ({
						type: "disc",
						centre: end,
						radius: RAIL.endRadius + wider,
						tone,
					}),
				),
			];
			return [
				...drawn({ team, shade: RAIL.casingShade }, RAIL.casingWidth),
				...drawn({ team, shade: RAIL.shade }, 0),
				{
					type: "disc",
					centre: points[0],
					radius: RAIL.headMiddleRadius,
					tone: { grey: RAIL.headGrey },
				},
			];
		}
	}
}

/** The tone as a CSS colour, given the teams' `#rrggbb` colours. */
export function colourOf(tone: MarkTone, teamColours: readonly string[]) {
	if ("grey" in tone) {
		const grey = Math.round(tone.grey);
		return `rgb(${grey}, ${grey}, ${grey})`;
	}

	const hex = tone.team === null ? NEUTRAL_COLOUR : teamColours[tone.team];
	const channels = [1, 3, 5].map((at) => {
		const channel = Number.parseInt(hex.slice(at, at + 2), 16);
		return Math.round(
			tone.shade <= 1
				? channel * tone.shade
				: channel + (255 - channel) * Math.min(tone.shade - 1, 1),
		);
	});
	return `rgb(${channels.join(", ")})`;
}

function ringShape(
	mark: MapMark,
	projection: MapProjection.Projection,
): MarkShape {
	return {
		type: "ring",
		...reachOf(mark, projection),
		width: REACH_RING.width * projection.scale,
		tone: { team: mark.team, shade: REACH_RING.shade },
	};
}

/**
 * The faces turned by the mark's yaw and moved to `at`, as the map's view shows them: the ones
 * facing the viewer, the farthest first, each lit by how it faces the light.
 */
function solidShapes(
	faces: Face[],
	mark: MapMark,
	at: WorldPoint,
	projection: MapProjection.Projection,
): MarkShape[] {
	const sin = Math.sin(mark.yaw);
	const cos = Math.cos(mark.yaw);
	const placed = ([x, y, z]: WorldPoint): WorldPoint => [
		x * cos + z * sin + at[0],
		y + at[1],
		-x * sin + z * cos + at[2],
	];
	const viewYaw = (projection.yaw * Math.PI) / 180;
	const tilt = (projection.tilt * Math.PI) / 180;

	const seen = faces.flatMap((face, index) => {
		const corners = face.corners.map(placed);
		const [normalX, normalY, normalZ] = normalOf(corners);
		// the normal as the viewer sees it, x to the right, z down the map
		const viewed: WorldPoint = [
			normalX * Math.cos(viewYaw) + normalZ * Math.sin(viewYaw),
			normalY,
			-normalX * Math.sin(viewYaw) + normalZ * Math.cos(viewYaw),
		];
		if (viewed[1] * Math.cos(tilt) + viewed[2] * Math.sin(tilt) <= 0) return [];

		const light = Math.max(
			0,
			viewed[0] * LIGHT[0] + viewed[1] * LIGHT[1] + viewed[2] * LIGHT[2],
		);
		const depth =
			corners.reduce(
				(sum, corner) => sum + MapProjection.depthOf(projection, corner),
				0,
			) / corners.length;
		return [
			{
				index,
				depth,
				shape: {
					type: "polygon" as const,
					points: corners.map((corner) =>
						MapProjection.toRender(projection, corner),
					),
					tone: face.tone(light),
				},
				isOverlay: face.isOverlay === true,
			},
		];
	});

	// an overlay keeps its place after the face it lies on
	const order = new Map<number, number>();
	let lastDepth = 0;
	for (const face of seen) {
		if (!face.isOverlay) lastDepth = face.depth;
		order.set(face.index, lastDepth);
	}
	return seen
		.sort(
			(a, b) => order.get(a.index)! - order.get(b.index)! || a.index - b.index,
		)
		.map(({ shape }) => shape);
}

function checkpointFaces(team: TeamIndex | null): Face[] {
	const lit = (light: number): MarkTone => ({
		team,
		shade: 0.6 + 0.4 * light,
	});
	const [footBottom, footTop] = CHECKPOINT.foot;
	const top = CHECKPOINT.collar[1][1];

	return [
		...sideFaces(CHECKPOINT.foot, () => ({
			grey: CHECKPOINT.footGrey,
		})).flatMap((face): Face[] => {
			// the team's colour comes down the foot's side in a tooth
			const along = (height: number) =>
				(height - footBottom[1]) / (footTop[1] - footBottom[1]);
			const at = (from: WorldPoint, to: WorldPoint, share: number) =>
				from.map(
					(value, axis) => value + (to[axis] - value) * share,
				) as WorldPoint;
			const [bottomA, bottomB, topB, topA] = face.corners;
			const cornerA = at(bottomA, topA, along(CHECKPOINT.teeth.corner));
			const cornerB = at(bottomB, topB, along(CHECKPOINT.teeth.corner));
			const middle = at(
				at(bottomA, bottomB, 0.5),
				at(topA, topB, 0.5),
				along(CHECKPOINT.teeth.middle),
			);
			return [
				face,
				{
					corners: [cornerA, middle, cornerB, topB, topA],
					tone: lit,
					isOverlay: true,
				},
			];
		}),
		...sideFaces(CHECKPOINT.collar, lit),
		{
			corners: ringCorners(CHECKPOINT.collar[1][0], top, SOLID_SIDES),
			tone: () => ({ team, shade: 1.04 }),
		},
		{
			corners: ringCorners(CHECKPOINT.holeRadius, top, 24),
			tone: () => ({ grey: CHECKPOINT.holeGrey }),
			isOverlay: true,
		},
	];
}

/** A cleared checkpoint: the same solid shut, in greys. */
function clearedCheckpointFaces(): Face[] {
	const [dark, light] = CHECKPOINT.clearedGreys;
	return [
		...sideFaces(CHECKPOINT.foot, () => ({ grey: CHECKPOINT.footGrey })),
		...sideFaces(CHECKPOINT.collar, (share) => ({
			grey: dark + (light - dark) * share,
		})),
		{
			corners: ringCorners(
				CHECKPOINT.collar[1][0],
				CHECKPOINT.collar[1][1],
				SOLID_SIDES,
			),
			tone: () => ({ grey: light }),
		},
	];
}

function goalFaces(): Face[] {
	const [dark, light] = GOAL.sideGreys;
	return [
		...sideFaces(GOAL.foot, (share) => ({
			grey: dark + (light - dark) * share,
		})),
		{
			corners: ringCorners(GOAL.foot[1][0], GOAL.foot[1][1], SOLID_SIDES),
			tone: () => ({ grey: GOAL.topGrey }),
		},
	];
}

/** A ball of the basket's radius around the origin, each facet dark or a patch of the team's colour. */
function ballFaces(team: TeamIndex | null): Face[] {
	const reach = Math.cos((BASKET.patchAngle * Math.PI) / 180);
	const patches = BASKET.patches.map((patch) => normalized([...patch]));
	const corner = (ring: number, segment: number): WorldPoint => {
		const latitude = (ring / BASKET.rings - 0.5) * Math.PI;
		const longitude = (segment / BASKET.segments) * 2 * Math.PI;
		return [
			BASKET.radius * Math.cos(latitude) * Math.cos(longitude),
			BASKET.radius * Math.sin(latitude),
			BASKET.radius * Math.cos(latitude) * Math.sin(longitude),
		];
	};

	const faces: Face[] = [];
	for (let ring = 0; ring < BASKET.rings; ring++) {
		for (let segment = 0; segment < BASKET.segments; segment++) {
			const corners = [
				corner(ring, segment),
				corner(ring + 1, segment),
				corner(ring + 1, segment + 1),
				corner(ring, segment + 1),
			];
			const [x, y, z] = normalized(corner(ring + 0.5, segment + 0.5));
			const isOnPatch = patches.some(
				(patch) => x * patch[0] + y * patch[1] + z * patch[2] > reach,
			);
			faces.push({
				// at a pole two corners are one
				corners:
					ring === 0
						? corners.slice(1)
						: ring === BASKET.rings - 1
							? [corners[0], corners[1], corners[3]]
							: corners,
				tone: isOnPatch
					? (light) => ({ team, shade: 0.7 + 0.3 * light })
					: (light) => ({ grey: BASKET.darkGrey * (0.5 + 0.75 * light) }),
			});
		}
	}
	return faces;
}

/** A solid with upright sides around an outline seen from above (x and z), from its bottom to its top. */
function prismFaces(
	{ outline, bottom, top }: NonNullable<MapMark["solid"]>,
	sideTone: Face["tone"],
	topTone: Face["tone"],
): Face[] {
	// counter-clockwise seen from above with z down, as the faces of the other solids go
	const turnsTheOtherWay =
		outline.reduce((sum, [x, z], index) => {
			const [nextX, nextZ] = outline[(index + 1) % outline.length];
			return sum + x * nextZ - nextX * z;
		}, 0) > 0;
	const corners = turnsTheOtherWay ? [...outline].reverse() : outline;
	const ring = (height: number) =>
		corners.map(([x, z]): WorldPoint => [x, height, z]);
	const lower = ring(bottom);
	const upper = ring(top);

	return [
		...corners.map((_, side): Face => {
			const next = (side + 1) % corners.length;
			return {
				corners: [lower[side], lower[next], upper[next], upper[side]],
				tone: sideTone,
			};
		}),
		{ corners: upper, tone: topTone },
	];
}

/** The flat sides of a solid of {@link SOLID_SIDES} sides between the rings of the outline (radius and height each), bottom corners first. */
function sideFaces(
	outline: ReadonlyArray<readonly [radius: number, height: number]>,
	tone: Face["tone"],
): Face[] {
	const faces: Face[] = [];
	for (let ring = 0; ring + 1 < outline.length; ring++) {
		const lower = ringCorners(outline[ring][0], outline[ring][1], SOLID_SIDES);
		const upper = ringCorners(
			outline[ring + 1][0],
			outline[ring + 1][1],
			SOLID_SIDES,
		);
		for (let side = 0; side < SOLID_SIDES; side++) {
			const next = (side + 1) % SOLID_SIDES;
			faces.push({
				corners: [lower[side], lower[next], upper[next], upper[side]],
				tone,
			});
		}
	}
	return faces;
}

/** The corners of a flat ring around the vertical axis, counter-clockwise seen from above (x right, z down). */
function ringCorners(radius: number, height: number, sides: number) {
	return Array.from({ length: sides }, (_, side): WorldPoint => {
		const around = ((side + 0.5) / sides) * 2 * Math.PI;
		return [radius * Math.cos(around), height, -radius * Math.sin(around)];
	});
}

/** The direction a face's corners turn around, counter-clockwise seen from where it points. */
function normalOf(corners: WorldPoint[]): WorldPoint {
	// summed over every edge, so that corners nearly in a line don't decide it
	const normal = [0, 0, 0];
	for (const [index, [x, y, z]] of corners.entries()) {
		const [nextX, nextY, nextZ] = corners[(index + 1) % corners.length];
		normal[0] += (y - nextY) * (z + nextZ);
		normal[1] += (z - nextZ) * (x + nextX);
		normal[2] += (x - nextX) * (y + nextY);
	}
	return normalized(normal);
}

function normalized([x, y, z]: number[]): WorldPoint {
	const length = Math.hypot(x, y, z) || 1;
	return [x / length, y / length, z / length];
}
