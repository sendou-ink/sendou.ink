import { describe, expect, test } from "vitest";
import type { SpecialWeaponId } from "~/modules/in-game-lists/types";
import {
	BOOYAH_BOMB_ID,
	INK_STORM_ID,
	INK_VAC_ID,
	REEF_SLIDER_ID,
	SPLATTERCOLOR_SCREEN_ID,
	SUPER_CHUMP_ID,
	TRIPLE_SPLASHDOWN_ID,
	TRIZOOKA_ID,
} from "~/modules/in-game-lists/weapon-ids";
import * as PlanDocument from "./PlanDocument";
import * as PlanKit from "./PlanKit";
import * as PlanMap from "./PlanMap";
import * as PlanReach from "./PlanReach";

const TRIZOOKA_KIT = 40;
const BOOYAH_BOMB_KIT = 31;
const SUPER_CHUMP_KIT = 61;
const SPLATTERCOLOR_SCREEN_KIT = 32;
const INK_VAC_KIT = 80;
const ZIPCASTER_KIT = 200;
/** Splattershot Pro: Angle Shooter */
const ANGLE_SHOOTER_KIT = 70;
/** Annaki Splattershot Nova: Ink Mine */
const INK_MINE_KIT = 101;

/** Scorch Gorge, team A's slot 0 and team B's slot 4 on it. */
const STAGE_ID = 0;
const PLAYER_POSITION: PlanDocument.Point = [900, 500];

describe("PlanReach.reachOf", () => {
	test.each([
		{
			why: "Trizooka is shot straight from the player",
			specialWeaponId: TRIZOOKA_ID,
			expected: { target: "aim", line: "straight" },
		},
		{
			why: "Reefslider rides straight from the player",
			specialWeaponId: REEF_SLIDER_ID,
			expected: { target: "aim", line: "straight" },
		},
		{
			why: "Booyah Bomb is thrown to its marker",
			specialWeaponId: BOOYAH_BOMB_ID,
			expected: { target: "marker", line: "arc" },
		},
		{
			why: "Ink Vac sucks in front of the player without a line",
			specialWeaponId: INK_VAC_ID,
			expected: { target: "aim", line: null },
		},
	])("$why", ({ specialWeaponId, expected }) => {
		expect(PlanReach.reachOf(specialWeaponId as SpecialWeaponId)).toMatchObject(
			expected,
		);
	});

	test.each([
		{ why: "Kraken Royale", specialWeaponId: 17 },
		{ why: "Triple Splashdown", specialWeaponId: TRIPLE_SPLASHDOWN_ID },
	])("is null for $why, used where the player is", ({ specialWeaponId }) => {
		expect(PlanReach.reachOf(specialWeaponId as SpecialWeaponId)).toBeNull();
	});

	test.each([
		{ why: "Ink Storm's cloud drifts", id: INK_STORM_ID, impact: "drift" },
		{
			why: "Splattercolor Screen's wall",
			id: SPLATTERCOLOR_SCREEN_ID,
			impact: "wall",
		},
		{ why: "Ink Vac's suction", id: INK_VAC_ID, impact: "cone" },
		{
			why: "Super Chump's decoys spread",
			id: SUPER_CHUMP_ID,
			impact: "spread",
		},
	])("$why", ({ id, impact }) => {
		expect(
			PlanReach.reachOf(id as SpecialWeaponId)?.impacts.map(
				(reachImpact) => reachImpact.type,
			),
		).toContain(impact);
	});

	test("Super Chump can't land nearer than its nearest target", () => {
		expect(PlanReach.reachOf(SUPER_CHUMP_ID)?.minDistance).toBeGreaterThan(0);
	});

	test("Ink Vac's suction is as long whatever the aim", () => {
		const reach = PlanReach.reachOf(INK_VAC_ID)!;

		expect(reach.minDistance).toBe(reach.maxDistance);
	});
});

describe("PlanReach.aimTargetOf", () => {
	test.each([
		{ why: "team A towards the right", slot: 0, direction: 1 },
		{ why: "team B towards the left", slot: 4, direction: -1 },
	] as const)("aims as far as it reaches, $why", ({ slot, direction }) => {
		const document = boardWith(slot, { weaponId: TRIZOOKA_KIT });

		const target = PlanReach.aimTargetOf(document, slot)!;

		expect(target[1]).toBe(PLAYER_POSITION[1]);
		expect((target[0] - PLAYER_POSITION[0]) * direction).toBeCloseTo(
			mapDistance(document, TRIZOOKA_ID),
		);
	});

	test("keeps an aim beyond the reach within it, in the aim's direction", () => {
		const document = boardWith(0, {
			weaponId: TRIZOOKA_KIT,
			specialAim: [0, -5000],
		});

		expect(PlanReach.aimTargetOf(document, 0)).toEqual([
			PLAYER_POSITION[0],
			PLAYER_POSITION[1] - mapDistance(document, TRIZOOKA_ID),
		]);
	});

	test("is null out of special", () => {
		const document = boardWith(0, {
			weaponId: TRIZOOKA_KIT,
			specialActive: false,
		});

		expect(PlanReach.aimTargetOf(document, 0)).toBeNull();
	});

	test("is null for a thrown special, which lands where its marker is", () => {
		expect(
			PlanReach.aimTargetOf(boardWith(0, { weaponId: BOOYAH_BOMB_KIT }), 0),
		).toBeNull();
	});
});

describe("PlanReach.aimTowards", () => {
	test("is the offset from the token to a point within reach", () => {
		const document = boardWith(0, { weaponId: TRIZOOKA_KIT });

		expect(
			PlanReach.aimTowards(document, 0, [
				PLAYER_POSITION[0] + 30,
				PLAYER_POSITION[1] + 40,
			]),
		).toEqual([30, 40]);
	});
});

describe("PlanReach.withinThrow", () => {
	test("brings a point too far for the throw back within it", () => {
		const document = boardWith(0, { weaponId: BOOYAH_BOMB_KIT });

		const landing = PlanReach.withinThrow(
			document,
			0,
			[PLAYER_POSITION[0] + 5000, PLAYER_POSITION[1]],
			"special",
		);

		expect(landing[0] - PLAYER_POSITION[0]).toBeCloseTo(
			mapDistance(document, BOOYAH_BOMB_ID),
		);
	});

	test("pushes a point too near for Super Chump out to its nearest target", () => {
		const document = boardWith(0, { weaponId: SUPER_CHUMP_KIT });

		const landing = PlanReach.withinThrow(
			document,
			0,
			[PLAYER_POSITION[0] + 1, PLAYER_POSITION[1]],
			"special",
		);

		expect(landing[0] - PLAYER_POSITION[0]).toBeCloseTo(
			PlanReach.reachOf(SUPER_CHUMP_ID)!.minDistance * scaleOf(document),
		);
	});

	test("leaves a point be for a special that isn't thrown", () => {
		const document = boardWith(0, { weaponId: TRIZOOKA_KIT });

		expect(PlanReach.withinThrow(document, 0, [10, 10], "special")).toEqual([
			10, 10,
		]);
	});

	test.each([
		{ why: "Suction Bomb", weaponId: TRIZOOKA_KIT, distance: 17.12 },
		{
			why: "Angle Shooter",
			weaponId: ANGLE_SHOOTER_KIT,
			distance: 44.1,
		},
	] as const)(
		"brings a point too far for $why's throw back within it",
		({ weaponId, distance }) => {
			const document = boardWith(0, { weaponId });

			const landing = PlanReach.withinThrow(
				document,
				0,
				[PLAYER_POSITION[0], PLAYER_POSITION[1] - 5000],
				"sub",
			);

			expect(landing[0]).toBe(PLAYER_POSITION[0]);
			expect(PLAYER_POSITION[1] - landing[1]).toBeCloseTo(
				distance * scaleOf(document),
			);
		},
	);

	test("leaves a point within the sub's throw be", () => {
		const document = boardWith(0, { weaponId: TRIZOOKA_KIT });
		const point: PlanDocument.Point = [
			PLAYER_POSITION[0] + 30,
			PLAYER_POSITION[1] + 40,
		];

		expect(PlanReach.withinThrow(document, 0, point, "sub")).toBe(point);
	});

	test("leaves a point be for a sub put down where the player stands", () => {
		const document = boardWith(0, { weaponId: INK_MINE_KIT });

		expect(PlanReach.withinThrow(document, 0, [10, 10], "sub")).toEqual([
			10, 10,
		]);
	});

	test("leaves a point be while the thrower is off the map", () => {
		const document = boardWith(0, { weaponId: TRIZOOKA_KIT, hidden: true });

		expect(PlanReach.withinThrow(document, 0, [10, 10], "sub")).toEqual([
			10, 10,
		]);
	});
});

describe("PlanReach.shapesOf", () => {
	test("is the main weapon's circle out of special, at the map's scale", () => {
		const document = boardWith(0, {
			weaponId: TRIZOOKA_KIT,
			specialActive: false,
		});
		const [range] = PlanKit.rangesOfPlayer({
			weaponId: TRIZOOKA_KIT,
			specialActive: false,
		});

		expect(PlanReach.shapesOf(document)).toEqual([
			expect.objectContaining({
				type: "circle",
				center: PLAYER_POSITION,
				radius: range.radius * scaleOf(document),
			}),
		]);
	});

	test("draws the reach, the line to the aim and the blast there for an aimed special", () => {
		const document = boardWith(0, { weaponId: TRIZOOKA_KIT });

		expect(
			PlanReach.shapesOf(document).map((shape) =>
				shape.type === "circle" ? `${shape.type}:${shape.kind}` : shape.type,
			),
		).toEqual(["circle:reach", "line", "circle:blast"]);
	});

	test("draws nothing of an aimed special while the range is hidden", () => {
		const document = boardWith(0, {
			weaponId: TRIZOOKA_KIT,
			radiusShown: false,
		});

		expect(PlanReach.shapesOf(document)).toEqual([]);
	});

	test("draws an arc to a thrown special's marker in reach", () => {
		const document = withSpecialMarker(
			boardWith(0, { weaponId: BOOYAH_BOMB_KIT }),
			[PLAYER_POSITION[0] + 40, PLAYER_POSITION[1]],
		);

		expect(PlanReach.shapesOf(document)).toContainEqual(
			expect.objectContaining({
				type: "line",
				from: PLAYER_POSITION,
				to: [PLAYER_POSITION[0] + 40, PLAYER_POSITION[1]],
				isArc: true,
			}),
		);
	});

	test("leaves out the arc to a marker out of reach, still drawing its blast", () => {
		const document = withSpecialMarker(
			boardWith(0, { weaponId: BOOYAH_BOMB_KIT }),
			[PLAYER_POSITION[0] + 5000, PLAYER_POSITION[1]],
		);
		const shapes = PlanReach.shapesOf(document);

		expect(shapes.some((shape) => shape.type === "line")).toBe(false);
		expect(shapes).toContainEqual(
			expect.objectContaining({ type: "circle", kind: "blast" }),
		);
	});

	test("draws a thrown special's blast without its arc while the range is hidden", () => {
		const document = withSpecialMarker(
			boardWith(0, { weaponId: BOOYAH_BOMB_KIT, radiusShown: false }),
			[PLAYER_POSITION[0] + 40, PLAYER_POSITION[1]],
		);

		expect(PlanReach.shapesOf(document).map((shape) => shape.type)).toEqual([
			"circle",
		]);
	});

	test("moves Splattercolor Screen's wall on away from the thrower", () => {
		const landing: PlanDocument.Point = [
			PLAYER_POSITION[0] + 40,
			PLAYER_POSITION[1],
		];
		const document = withSpecialMarker(
			boardWith(0, { weaponId: SPLATTERCOLOR_SCREEN_KIT }),
			landing,
		);

		const wall = PlanReach.shapesOf(document).find(
			(shape) => shape.type === "wall",
		);

		expect(wall).toMatchObject({ from: landing });
		expect(wall?.type === "wall" && wall.to[0] > landing[0]).toBe(true);
	});

	test("draws Big Bubbler around the player even while the range is hidden", () => {
		// Splattershot Jr.: Big Bubbler
		const document = boardWith(0, { weaponId: 10, radiusShown: false });

		expect(PlanReach.shapesOf(document)).toEqual([
			expect.objectContaining({
				type: "circle",
				center: PLAYER_POSITION,
				kind: "reach",
			}),
		]);
	});

	test.each([
		{ why: "small after a short zip", zip: 3, radius: 6 * 0.714 },
		{ why: "growing with the zip", zip: 10.5, radius: 6 * 0.857 },
		{ why: "full after a long zip", zip: 20, radius: 6 },
	])("blasts at Zipcaster's hook point, $why", ({ zip, radius }) => {
		const document = boardWith(0, { weaponId: ZIPCASTER_KIT });
		const scale = scaleOf(document);
		document.slots[0]!.specialAim = [zip * scale, 0];

		const blast = PlanReach.shapesOf(document).find(
			(shape) => shape.type === "circle" && shape.kind === "blast",
		);

		expect(blast).toMatchObject({
			center: [PLAYER_POSITION[0] + zip * scale, PLAYER_POSITION[1]],
		});
		expect(blast?.type === "circle" ? blast.radius / scale : null).toBeCloseTo(
			radius,
		);
	});

	test("sucks with Ink Vac from the player to the aim", () => {
		const document = boardWith(0, { weaponId: INK_VAC_KIT });

		expect(PlanReach.shapesOf(document)).toContainEqual(
			expect.objectContaining({
				type: "cone",
				from: PLAYER_POSITION,
				to: PlanReach.aimTargetOf(document, 0),
			}),
		);
	});
});

function boardWith(
	slot: PlanDocument.SlotIndex,
	player: Partial<PlanDocument.PlanPlayer> & {
		weaponId: PlanDocument.PlanPlayer["weaponId"];
	},
): PlanDocument.PlanDocument {
	const document = PlanDocument.empty({ stageId: STAGE_ID, mode: "SZ" });
	document.slots[slot] = {
		...PlanDocument.newPlayer(player.weaponId),
		specialActive: true,
		radiusShown: true,
		position: PLAYER_POSITION,
		...player,
	};

	return document;
}

function withSpecialMarker(
	document: PlanDocument.PlanDocument,
	position: PlanDocument.Point,
): PlanDocument.PlanDocument {
	return {
		...document,
		markers: [{ id: "special1", kind: "special", owner: 0, position }],
	};
}

function scaleOf(document: PlanDocument.PlanDocument) {
	return PlanMap.scaleOf(PlanMap.keyOfPlan(document));
}

function mapDistance(
	document: PlanDocument.PlanDocument,
	specialWeaponId: SpecialWeaponId,
) {
	return PlanReach.reachOf(specialWeaponId)!.maxDistance * scaleOf(document);
}
