import { describe, expect, test } from "vitest";
import * as MapMarks from "./MapMarks";
import * as MapProjection from "./MapProjection";
import type { MapMark } from "./PlanMap";

const projection: MapProjection.Projection = {
	scale: 7.2,
	yaw: 335,
	tilt: 25,
	origin: [960, 536.6],
};

/** A cube of 3 units around where its mark stands, as a small sponge is. */
const CUBE: NonNullable<MapMark["solid"]> = {
	outline: [
		[1.5, 1.5],
		[1.5, -1.5],
		[-1.5, -1.5],
		[-1.5, 1.5],
	],
	bottom: -1.5,
	top: 1.5,
};

const mark = (
	kind: MapMark["kind"],
	changes: Partial<MapMark> = {},
): MapMark => ({
	kind,
	team: 1,
	at: [-25, 7.5, 17.5],
	yaw: 0,
	...(kind === "sponge" || kind === "bunker" ? { solid: CUBE } : {}),
	...(kind === "rail"
		? {
				path: [
					[-22, 9, 12],
					[-15, 10, 8],
				],
			}
		: {}),
	...changes,
});

const shapesOfType = <TType extends MapMarks.MarkShape["type"]>(
	shapes: MapMarks.MarkShape[],
	type: TType,
) =>
	shapes.filter(
		(shape): shape is Extract<MapMarks.MarkShape, { type: TType }> =>
			shape.type === type,
	);

/** The corners of every polygon of the shapes. */
const cornersOf = (shapes: MapMarks.MarkShape[]) =>
	shapesOfType(shapes, "polygon").flatMap((shape) => shape.points);

describe("MapMarks.shapesOf", () => {
	test("draws a spawner as a ring, the team's plate and the picture on top, around where it stands", () => {
		const spawn = mark("spawn");
		const shapes = MapMarks.shapesOf(spawn, projection);
		const centre = MapProjection.toRender(projection, spawn.at);

		expect(shapes.map((shape) => shape.type)).toEqual([
			"ring",
			"disc",
			"spawner",
		]);
		for (const shape of shapes) {
			expect("centre" in shape && shape.centre).toEqual(centre);
		}
	});

	test("draws a spawner the same size whatever the map's scale", () => {
		const sizes = [5.6, 8.7].map((scale) =>
			MapMarks.shapesOf(mark("spawn"), { ...projection, scale }).map(
				(shape) => "radius" in shape && shape.radius,
			),
		);

		expect(sizes[0]).toEqual(sizes[1]);
	});

	test("turns a spawner's picture with the spawner and against the map's view", () => {
		const turnOf = (yaw: number, viewYaw: number) =>
			shapesOfType(
				MapMarks.shapesOf(mark("spawn", { yaw }), {
					...projection,
					yaw: viewYaw,
				}),
				"spawner",
			)[0].turn;

		expect(turnOf(0, 0)).toBeCloseTo(0);
		expect(turnOf(Math.PI / 2, 0)).toBeCloseTo(-Math.PI / 2);
		expect(turnOf(0, 90)).toBeCloseTo(-Math.PI / 2);
	});

	test.each([
		{ kind: "checkpoint", height: 1 },
		{ kind: "basket", height: 4 },
	] as const)(
		"rings a $kind above where it stands, last",
		({ kind, height }) => {
			const reached = mark(kind);
			const shapes = MapMarks.shapesOf(reached, projection);
			const ring = shapes[shapes.length - 1];

			expect(ring).toMatchObject({
				type: "ring",
				centre: MapProjection.toRender(projection, [
					reached.at[0],
					reached.at[1] + height,
					reached.at[2],
				]),
				tone: { team: 1 },
			});
			expect(ring.type === "ring" && ring.radius).toBeCloseTo(5.05 * 7.2);
		},
	);

	test.each(["goal", "sponge", "bunker", "rail"] as const)(
		"rings no %s",
		(kind) => {
			expect(
				shapesOfType(MapMarks.shapesOf(mark(kind), projection), "ring"),
			).toEqual([]);
		},
	);

	test.each([
		{ kind: "checkpoint", reach: 3.5 },
		{ kind: "goal", reach: 3.2 },
		{ kind: "sponge", reach: 2.7 },
		{ kind: "bunker", reach: 2.7 },
	] as const)(
		"draws a $kind as a solid around where it stands",
		({ kind, reach }) => {
			const solid = mark(kind);
			const [x, y] = MapProjection.toRender(projection, solid.at);
			const corners = cornersOf(MapMarks.shapesOf(solid, projection));

			expect(corners.length).toBeGreaterThan(0);
			for (const [cornerX, cornerY] of corners) {
				expect(Math.hypot(cornerX - x, cornerY - y)).toBeLessThan(
					reach * projection.scale,
				);
			}
		},
	);

	test("draws a solid at the map's scale", () => {
		const widthAt = (scale: number) => {
			const xs = cornersOf(
				MapMarks.shapesOf(mark("goal"), { ...projection, scale }),
			).map(([x]) => x);
			return Math.max(...xs) - Math.min(...xs);
		};

		expect(widthAt(8) / widthAt(4)).toBeCloseTo(2);
	});

	test("leaves out the sides of a solid that face away from the viewer", () => {
		const sidesAt = (tilt: number) =>
			MapMarks.shapesOf(mark("checkpoint"), { ...projection, tilt }).length;

		expect(sidesAt(25)).toBeLessThan(sidesAt(0));
	});

	test("draws a checkpoint's hole right over its top", () => {
		const shapes = shapesOfType(
			MapMarks.shapesOf(mark("checkpoint"), projection),
			"polygon",
		);
		const top = shapes.findIndex(
			({ tone }) => "team" in tone && tone.shade === 1.04,
		);

		expect(top).toBeGreaterThan(-1);
		expect(shapes[top + 1].tone).toEqual({ grey: 18 });
		expect(shapes[top + 1].points.length).toBeGreaterThan(
			shapes[top].points.length,
		);
	});

	test("draws a basket as a dark ball with patches of the team's colour", () => {
		const tones = shapesOfType(
			MapMarks.shapesOf(mark("basket"), projection),
			"polygon",
		).map((shape) => shape.tone);

		expect(tones.some((tone) => "team" in tone)).toBe(true);
		expect(tones.some((tone) => "grey" in tone)).toBe(true);
	});

	test("colours a mark by its team", () => {
		const teams = new Set(
			MapMarks.shapesOf(mark("sponge", { team: 0 }), projection).map(
				(shape) =>
					shape.type === "polygon" && "team" in shape.tone && shape.tone.team,
			),
		);

		expect([...teams]).toEqual([0]);
	});
});

describe("MapMarks.shapesOf of a cleared checkpoint", () => {
	test("has no ring and nothing in the team's colour", () => {
		const shapes = MapMarks.shapesOf(mark("checkpoint"), projection, {
			isCleared: true,
		});

		expect(shapesOfType(shapes, "ring")).toEqual([]);
		expect(
			shapesOfType(shapes, "polygon").some(({ tone }) => "team" in tone),
		).toBe(false);
	});

	test("leaves every other kind of mark as it is", () => {
		expect(
			MapMarks.shapesOf(mark("basket"), projection, { isCleared: true }),
		).toEqual(MapMarks.shapesOf(mark("basket"), projection));
	});
});

describe("MapMarks.shapesOf of an open basket", () => {
	test("is a rim in the team's colour around a dark hole, inside the ring it keeps", () => {
		const basket = mark("basket", { team: 1 });
		const shapes = MapMarks.shapesOf(basket, projection, { isOpen: true });
		const [rim, reach] = shapesOfType(shapes, "ring");
		const [hole] = shapesOfType(shapes, "disc");

		expect(shapesOfType(shapes, "polygon")).toEqual([]);
		expect(hole.tone).toEqual({ grey: expect.any(Number) });
		expect(rim).toMatchObject({ centre: hole.centre, radius: hole.radius });
		expect(rim.tone).toMatchObject({ team: 1 });
		expect(reach).toMatchObject(MapMarks.reachOf(basket, projection));
		expect(rim.radius).toBeLessThan(reach.radius);
	});

	test("leaves every other kind of mark as it is", () => {
		expect(
			MapMarks.shapesOf(mark("checkpoint"), projection, { isOpen: true }),
		).toEqual(MapMarks.shapesOf(mark("checkpoint"), projection));
	});
});

describe("MapMarks.hasClearedCheckpoint", () => {
	test.each([
		{ why: "one of the team's", cleared: ["1-1"], team: 1, expected: true },
		{
			why: "only the other team's",
			cleared: ["0-0"],
			team: 1,
			expected: false,
		},
		{ why: "none", cleared: [], team: 0, expected: false },
	] as const)("$why cleared", ({ cleared, team, expected }) => {
		expect(MapMarks.hasClearedCheckpoint(cleared, team)).toBe(expected);
	});
});

describe("MapMarks.shapesOf of what the game's minimap leaves out", () => {
	test("draws a sponge as the solid its data gives, turned by its yaw, in its team's colour", () => {
		const straight = cornersOf(MapMarks.shapesOf(mark("sponge"), projection));
		const turned = cornersOf(
			MapMarks.shapesOf(mark("sponge", { yaw: Math.PI / 2 }), projection),
		);
		const eighthTurned = cornersOf(
			MapMarks.shapesOf(mark("sponge", { yaw: Math.PI / 4 }), projection),
		);
		const widthOf = (corners: Array<[number, number]>) =>
			Math.max(...corners.map(([x]) => x)) -
			Math.min(...corners.map(([x]) => x));

		// a cube looks the same after a quarter turn, and wider after an eighth
		expect(widthOf(turned)).toBeCloseTo(widthOf(straight));
		expect(widthOf(eighthTurned)).not.toBeCloseTo(widthOf(straight), 0);
		for (const { tone } of shapesOfType(
			MapMarks.shapesOf(mark("sponge"), projection),
			"polygon",
		)) {
			expect(tone).toMatchObject({ team: 1 });
		}
	});

	test("edges a sponge's faces in a darker shade of its colour, a bunker's not", () => {
		const facesOf = (kind: "sponge" | "bunker") =>
			shapesOfType(MapMarks.shapesOf(mark(kind), projection), "polygon");

		for (const { tone, edge } of facesOf("sponge")) {
			expect(edge?.tone).toMatchObject({ team: 1 });
			expect((edge!.tone as { shade: number }).shade).toBeLessThan(
				(tone as { shade: number }).shade,
			);
		}
		for (const { edge } of facesOf("bunker")) expect(edge).toBeUndefined();
	});

	test("draws a taller solid taller", () => {
		const heightOf = (top: number) => {
			const ys = cornersOf(
				MapMarks.shapesOf(
					mark("sponge", { solid: { ...CUBE, top } }),
					projection,
				),
			).map(([, y]) => y);
			return Math.max(...ys) - Math.min(...ys);
		};

		expect(heightOf(4.5)).toBeGreaterThan(heightOf(1.5));
	});

	test("draws a bunker in nobody's colour under a dark top", () => {
		const tones = shapesOfType(
			MapMarks.shapesOf(mark("bunker", { team: null }), projection),
			"polygon",
		).map(({ tone }) => tone);

		expect(tones.at(-1)).toEqual({ grey: expect.any(Number) });
		expect(tones.slice(0, -1).length).toBeGreaterThan(0);
		for (const tone of tones.slice(0, -1)) {
			expect(tone).toMatchObject({ team: null });
		}
	});

	test("draws nothing for a sponge or a bunker without a solid", () => {
		expect(
			MapMarks.shapesOf(mark("sponge", { solid: undefined }), projection),
		).toEqual([]);
		expect(
			MapMarks.shapesOf(mark("bunker", { solid: undefined }), projection),
		).toEqual([]);
	});

	test("draws an ink rail as a line through its positions with a dot at each end, the head's with a light middle", () => {
		const rail = mark("rail");
		const shapes = MapMarks.shapesOf(rail, projection);
		const [, line] = shapesOfType(shapes, "line");
		const [, , ...discs] = shapesOfType(shapes, "disc");
		const head = MapProjection.toRender(projection, rail.at);
		const end = MapProjection.toRender(projection, rail.path!.at(-1)!);

		expect(line.points).toEqual(
			[rail.at, ...rail.path!].map((point) =>
				MapProjection.toRender(projection, point),
			),
		);
		expect(discs.map(({ centre }) => centre)).toEqual([head, end, head]);
		expect(discs[2].radius).toBeLessThan(discs[0].radius);
		expect(discs[2].tone).toEqual({ grey: expect.any(Number) });
		expect(line.tone).toMatchObject({ team: 1 });
	});

	test("cases an ink rail in a darker, wider line drawn under it", () => {
		const shapes = MapMarks.shapesOf(mark("rail"), projection);
		const [casing, line] = shapesOfType(shapes, "line");
		const [casingHead, , head] = shapesOfType(shapes, "disc");
		const shadeOf = ({ tone }: { tone: MapMarks.MarkTone }) =>
			(tone as { shade: number }).shade;

		expect(casing.points).toEqual(line.points);
		expect(casing.width).toBeGreaterThan(line.width);
		expect(casingHead.radius).toBeGreaterThan(head.radius);
		expect(shadeOf(casing)).toBeLessThan(shadeOf(line));
		expect(shapes.indexOf(casingHead)).toBeLessThan(shapes.indexOf(line));
	});
});

describe("MapMarks.coverOf", () => {
	test("is around a spawner's ring, the same size at any scale", () => {
		const spawn = mark("spawn");
		const ring = shapesOfType(MapMarks.shapesOf(spawn, projection), "ring")[0];
		const cover = MapMarks.coverOf(spawn, projection);

		expect(cover.centre[0]).toBeCloseTo(ring.centre[0]);
		expect(cover.centre[1]).toBeCloseTo(ring.centre[1]);
		expect(cover.radius).toBeCloseTo(ring.radius + ring.width / 2);
		expect(
			MapMarks.coverOf(spawn, { ...projection, scale: projection.scale * 2 })
				.radius,
		).toBeCloseTo(cover.radius);
	});

	test.each(["checkpoint", "goal", "basket", "sponge", "bunker"] as const)(
		"is around every corner of a %s's solid, without its ring",
		(kind) => {
			const { centre, radius } = MapMarks.coverOf(mark(kind), projection);
			const corners = shapesOfType(
				MapMarks.shapesOf(mark(kind), projection),
				"polygon",
			).flatMap(({ points }) => points);

			expect(corners.length).toBeGreaterThan(0);
			expect(radius).toBeLessThan(
				MapMarks.reachOf(mark("checkpoint"), projection).radius,
			);
			for (const [x, y] of corners) {
				expect(Math.hypot(x - centre[0], y - centre[1])).toBeLessThanOrEqual(
					radius + 1e-6,
				);
			}
		},
	);
});

describe("MapMarks.checkpointIds", () => {
	test("names each checkpoint by its team and its place among that team's, and nothing else", () => {
		expect(
			MapMarks.checkpointIds([
				mark("spawn", { team: 0 }),
				mark("checkpoint", { team: 1 }),
				mark("checkpoint", { team: 0 }),
				mark("goal", { team: 0 }),
				mark("checkpoint", { team: 1 }),
			]),
		).toEqual([null, "1-0", "0-0", null, "1-1"]);
	});
});

describe("MapMarks.reachOf", () => {
	test("is a checkpoint's ring", () => {
		const checkpoint = mark("checkpoint");
		const shapes = MapMarks.shapesOf(checkpoint, projection);
		const ring = shapesOfType(shapes, "ring")[0];

		expect(MapMarks.reachOf(checkpoint, projection)).toEqual({
			centre: ring.centre,
			radius: ring.radius,
		});
	});
});

describe("MapMarks.colourOf of nobody's tone", () => {
	test("is the same purple whatever the teams' colours are", () => {
		const tone = { team: null, shade: 1 };

		expect(MapMarks.colourOf(tone, ["#ff0000", "#00ff00"])).toBe(
			MapMarks.colourOf(tone, ["#123456", "#654321"]),
		);
		expect(MapMarks.colourOf(tone, ["#ff0000", "#00ff00"])).not.toBe(
			MapMarks.colourOf({ team: 0, shade: 1 }, ["#ff0000", "#00ff00"]),
		);
	});
});

describe("MapMarks.colourOf", () => {
	const TEAM_COLOURS = ["#3d63f5", "#f5c518"];

	test.each([
		{ why: "a grey", tone: { grey: 22.4 }, colour: "rgb(22, 22, 22)" },
		{
			why: "the team's colour as it is",
			tone: { team: 1, shade: 1 },
			colour: "rgb(245, 197, 24)",
		},
		{
			why: "the team's colour darkened",
			tone: { team: 0, shade: 0.5 },
			colour: "rgb(31, 50, 123)",
		},
		{
			why: "the team's colour lightened towards white",
			tone: { team: 0, shade: 1.5 },
			colour: "rgb(158, 177, 250)",
		},
	] as const)("gives $why", ({ tone, colour }) => {
		expect(MapMarks.colourOf(tone, TEAM_COLOURS)).toBe(colour);
	});
});
