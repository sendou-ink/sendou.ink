import { describe, expect, test, vi } from "vitest";
import {
	BOOYAH_BOMB_ID,
	TRIZOOKA_ID,
} from "~/modules/in-game-lists/weapon-ids";
import { typicalPlan } from "../tests/fixtures";
import * as PlanArrows from "./PlanArrows";
import * as PlanCommands from "./PlanCommands";
import * as PlanDocument from "./PlanDocument";
import * as PlanEditor from "./PlanEditor";
import * as PlanMap from "./PlanMap";
import * as PlanReach from "./PlanReach";

/** Every other map has no cutout, so its bounds are the whole render. RM reaches further left. */
vi.mock("../map-cutouts.json", () => ({
	default: { "5-SZ": [400, 100, 800, 600], "5-RM": [300, 100, 700, 600] },
}));
const CUTOUT_STAGE_ID = 5;
/** Where the tower stands in `towerPlan`, away from every token. */
const TOWER: PlanDocument.Point = [900, 600];
/** Where drawings are kept in the tests: the whole render. */
const DRAWING_AREA = { x: 0, y: 0, width: 1920, height: 1080 };

describe("PlanCommands.switchMap", () => {
	test("keeps the players in their slots and clears the board", () => {
		const plan = typicalPlan();
		plan.slots[2] = { ...plan.slots[2]!, hidden: true };
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.switchMap(editor.getDocument(), { stageId: 3 }));

		const document = editor.getDocument();
		expect(document.stageId).toBe(3);
		expect(document.slots.map((player) => player?.weaponId)).toEqual(
			typicalPlan().slots.map((player) => player?.weaponId),
		);
		expect(document.slots.map((player) => player?.hidden)).toEqual([
			false,
			false,
			true,
			false,
			false,
			false,
			false,
			false,
		]);
		expect(document.markers).toEqual([]);
		expect(document.drawings).toEqual([]);
		expect(document.ink.every((cell) => cell === 0)).toBe(true);
		expect(document.objective).toEqual({ mode: "SZ", zones: {} });
	});

	test("puts every token back where a newly added player of its slot goes", () => {
		const plan = typicalPlan();
		plan.slots[2] = { ...plan.slots[2]!, hidden: true };
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.switchMap(editor.getDocument(), { stageId: 3 }));

		const empty = PlanDocument.empty({ stageId: 3, mode: "SZ" });
		const newPlayerPositions = plan.slots.map((_, slot) => {
			const added = PlanEditor.create(empty);
			added.apply(
				PlanCommands.setWeapon(empty, slot as PlanDocument.SlotIndex, 40),
			);
			return added.getDocument().slots[slot]?.position;
		});
		expect(
			editor.getDocument().slots.map((player) => player?.position),
		).toEqual(newPlayerPositions);
	});

	test("is undone in one step", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.switchMap(editor.getDocument(), { stageId: 3 }));
		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
		expect(editor.canUndo()).toBe(false);
	});

	test("changes nothing for the map the plan is on", () => {
		const plan = typicalPlan();

		expect(PlanCommands.switchMap(plan, { stageId: plan.stageId })).toEqual([]);
	});

	test.each([
		{ why: "a stage that has it", stageId: 7, expected: "lowTide" },
		{ why: "a stage without it", stageId: 3, expected: undefined },
	] as const)("sets the variant for $why", ({ stageId, expected }) => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(
			PlanCommands.switchMap(editor.getDocument(), {
				stageId,
				variant: "lowTide",
			}),
		);

		expect(editor.getDocument().variant).toBe(expected);
	});

	test.each([
		{ why: "high to low tide", from: undefined, to: "lowTide" },
		{ why: "low to high tide", from: "lowTide", to: undefined },
	] as const)(
		"switches the water level from $why on the same stage, clearing the board",
		({ from, to }) => {
			const editor = PlanEditor.create({
				...typicalPlan(),
				stageId: 7,
				variant: from,
			});

			editor.apply(
				PlanCommands.switchMap(editor.getDocument(), {
					stageId: 7,
					variant: to,
				}),
			);

			expect(editor.getDocument().variant).toBe(to);
			expect(editor.getDocument().drawings).toEqual([]);
		},
	);

	test("makes the map blank, clearing the board and keeping the low tide off it", () => {
		const editor = PlanEditor.create({
			...typicalPlan(),
			stageId: 7,
			variant: "lowTide",
		});

		editor.apply(
			PlanCommands.switchMap(editor.getDocument(), { stageId: null }),
		);

		const document = editor.getDocument();
		expect(document.stageId).toBeNull();
		expect(document.variant).toBeUndefined();
		expect(document.drawings).toEqual([]);
		expect(document.slots.every((player) => player !== null)).toBe(true);
	});

	test("puts the tokens on the team sides of the whole render on a blank map", () => {
		const editor = PlanEditor.create({
			...typicalPlan(),
			stageId: CUTOUT_STAGE_ID,
		});

		editor.apply(
			PlanCommands.switchMap(editor.getDocument(), { stageId: null }),
		);

		const blank = PlanDocument.empty({ stageId: null, mode: "SZ" });
		const added = PlanEditor.create(blank);
		added.apply(PlanCommands.setWeapon(blank, 0, 40));
		expect(editor.getDocument().slots[0]?.position).toEqual(
			added.getDocument().slots[0]?.position,
		);
		expect(editor.getDocument().slots[0]?.position?.[0]).toBeLessThan(400);
	});

	test("changes nothing for a blank map made blank", () => {
		const plan = { ...typicalPlan(), stageId: null };

		expect(PlanCommands.switchMap(plan, { stageId: null })).toEqual([]);
	});
});

describe("PlanCommands.clearBoard", () => {
	test("leaves an empty board of the same map and team colours", () => {
		const plan = typicalPlan();
		plan.teams = [{ color: "#111111" }, { color: "#222222" }];
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.clearBoard(editor.getDocument()));

		expect(editor.getDocument()).toEqual({
			...PlanDocument.empty({ stageId: plan.stageId, mode: "SZ" }),
			teams: plan.teams,
		});
	});

	test("keeps the layout variant", () => {
		const plan = { ...typicalPlan(), variant: "lowTide" as const };
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.clearBoard(editor.getDocument()));

		expect(editor.getDocument().variant).toBe("lowTide");
	});

	test("is undone in one step", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.clearBoard(editor.getDocument()));
		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
		expect(editor.canUndo()).toBe(false);
	});

	test("changes nothing on an empty board", () => {
		expect(
			PlanCommands.clearBoard(PlanDocument.empty({ stageId: 3, mode: "RM" })),
		).toEqual([]);
	});
});

describe("PlanCommands.switchMode", () => {
	test("resets only the objective", () => {
		const plan = typicalPlan();

		const operations = PlanCommands.switchMode(plan, "RM");

		expect(operations).toEqual([
			{ type: "setObjective", objective: PlanDocument.emptyObjective("RM") },
		]);
	});

	test("changes nothing for the same mode", () => {
		expect(PlanCommands.switchMode(typicalPlan(), "SZ")).toEqual([]);
	});

	test.each([
		{
			why: "keeps a layout the stage has in the new mode too",
			stageId: 7,
			variant: "lowTide",
			expected: "lowTide",
		},
		{
			why: "goes back to the standard layout when the new mode hasn't the plan's",
			stageId: 20,
			variant: "centreLeft",
			expected: undefined,
		},
	] as const)("$why", ({ stageId, variant, expected }) => {
		const editor = PlanEditor.create({
			...PlanDocument.empty({ stageId, mode: "SZ" }),
			variant,
		});

		editor.apply(PlanCommands.switchMode(editor.getDocument(), "TC"));

		expect(editor.getDocument().variant).toBe(expected);
		expect(editor.getDocument().objective.mode).toBe("TC");
	});
});

describe("PlanCommands.setWeapon", () => {
	test("fills an empty slot with a new player on their team's side of the map", () => {
		const plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.setWeapon(plan, 2, 40));
		editor.apply(PlanCommands.setWeapon(editor.getDocument(), 6, 50));

		const [teamA, teamB] = [2, 6].map(
			(slot) => editor.getDocument().slots[slot]!,
		);
		expect(teamA).toMatchObject({ weaponId: 40, hidden: false });
		expect(teamA.position![0]).toBeLessThan(PlanDocument.MAP_SIZE.width / 2);
		expect(teamB.position![0]).toBeGreaterThan(PlanDocument.MAP_SIZE.width / 2);
	});

	test("leaves a new player off the map with onMap: false", () => {
		const plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.setWeapon(plan, 2, 40, { onMap: false }));

		expect(editor.getDocument().slots[2]).toEqual(PlanDocument.newPlayer(40));
	});

	test("stacks a team's new players top to bottom in slot order", () => {
		let plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });
		for (const slot of [0, 1, 2, 3] as const) {
			const editor = PlanEditor.create(plan);
			editor.apply(PlanCommands.setWeapon(plan, slot, 40));
			plan = editor.getDocument();
		}

		const ys = plan.slots.slice(0, 4).map((player) => player!.position![1]);
		expect(ys).toEqual([...ys].sort((a, b) => a - b));
		expect(new Set(ys).size).toBe(4);
	});

	test("switches the weapon, keeping the token and dropping the old kit's markers", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.setWeapon(editor.getDocument(), 5, 50));

		const document = editor.getDocument();
		expect(document.slots[5]).toEqual({
			...typicalPlan().slots[5],
			weaponId: 50,
			specialActive: false,
		});
		expect(document.markers.map((marker) => marker.owner)).toEqual([0, 4]);
	});

	test("is undone in one step", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.setWeapon(editor.getDocument(), 5, 50));
		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
	});

	test("changes nothing for the same weapon", () => {
		const plan = typicalPlan();

		expect(PlanCommands.setWeapon(plan, 0, plan.slots[0]!.weaponId)).toEqual(
			[],
		);
	});
});

describe("PlanCommands.emptySlot", () => {
	test("removes the player and their markers, undone in one step", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.emptySlot(editor.getDocument(), 0));

		expect(editor.getDocument().slots[0]).toBeNull();
		expect(editor.getDocument().markers.map((marker) => marker.owner)).toEqual([
			4, 5,
		]);

		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
	});

	test("changes nothing for an empty slot", () => {
		const plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });

		expect(PlanCommands.emptySlot(plan, 0)).toEqual([]);
	});
});

describe("PlanCommands.placePlayer", () => {
	const planWith = (player: Partial<PlanDocument.PlanPlayer>) => {
		const plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });
		plan.slots[1] = { ...PlanDocument.newPlayer(40), ...player };
		plan.slots[5] = { ...PlanDocument.newPlayer(50), ...player };
		return plan;
	};

	const placedAt = (
		plan: PlanDocument.PlanDocument,
		slot: PlanDocument.SlotIndex,
		position?: PlanDocument.Point,
	) => {
		const editor = PlanEditor.create(plan);
		editor.apply(PlanCommands.placePlayer(plan, slot, position));
		return editor.getDocument().slots[slot];
	};

	test("puts an unplaced token on its team's side", () => {
		const teamA = placedAt(planWith({}), 1)!.position!;
		const teamB = placedAt(planWith({}), 5)!.position!;

		expect(teamA[0]).toBeLessThan(PlanDocument.MAP_SIZE.width / 2);
		expect(teamB[0]).toBeGreaterThan(PlanDocument.MAP_SIZE.width / 2);
	});

	test("shows a hidden token where it was", () => {
		expect(
			placedAt(planWith({ hidden: true, position: [100, 200] }), 1),
		).toMatchObject({
			hidden: false,
			position: [100, 200],
		});
	});

	test("moves the token to the given position, kept on the map", () => {
		expect(
			placedAt(planWith({ position: [100, 200] }), 1, [2500.4, 300.6])
				?.position,
		).toEqual([PlanDocument.MAP_SIZE.width, 301]);
	});

	test("changes nothing for a token already on the map", () => {
		expect(
			PlanCommands.placePlayer(planWith({ position: [100, 200] }), 1),
		).toEqual([]);
	});

	test("changes nothing for an empty slot", () => {
		expect(PlanCommands.placePlayer(planWith({}), 0)).toEqual([]);
	});
});

describe("PlanCommands.setStatus", () => {
	test("puts the player in the status", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.setStatus(editor.getDocument(), 2, "sharking"));

		expect(editor.getDocument().slots[2]?.status).toBe("sharking");
	});

	test("ends the special but leaves its marker where it was placed", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.setStatus(editor.getDocument(), 5, "dead"));

		expect(editor.getDocument().slots[5]).toMatchObject({
			status: "dead",
			specialActive: false,
		});
		expect(editor.getDocument().markers).toEqual(typicalPlan().markers);
	});

	test("changes nothing for the status the player is in", () => {
		expect(PlanCommands.setStatus(typicalPlan(), 6, "dead")).toEqual([]);
	});
});

describe("PlanCommands.toggleSpecial", () => {
	test("a placed special drops its marker next to the token", () => {
		// Splattershot Pro FRZ-N: Tenta Missiles
		const plan = typicalPlan();
		plan.slots[1] = { ...plan.slots[1]!, weaponId: 72 };
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.toggleSpecial(editor.getDocument(), 1));

		expect(editor.getDocument().slots[1]?.specialActive).toBe(true);
		const marker = editor.getDocument().markers.at(-1);
		expect(marker).toMatchObject({ kind: "special", owner: 1 });
		expect(
			distance(marker!.position, editor.getDocument().slots[1]!.position!),
		).toBeCloseTo(70, 0);
	});

	test("Big Bubbler, put down where the player is, drops no marker", () => {
		// Splat Roller: Big Bubbler
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.toggleSpecial(editor.getDocument(), 1));

		expect(editor.getDocument().slots[1]?.specialActive).toBe(true);
		expect(editor.getDocument().markers).toEqual(typicalPlan().markers);
	});

	test("a special used where the player is drops no marker", () => {
		// Splattershot: Trizooka
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.toggleSpecial(editor.getDocument(), 0));

		expect(editor.getDocument().slots[0]?.specialActive).toBe(true);
		expect(editor.getDocument().markers).toEqual(typicalPlan().markers);
	});

	test("brings a dead player back to normal", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.toggleSpecial(editor.getDocument(), 6));

		expect(editor.getDocument().slots[6]).toMatchObject({
			status: "normal",
			specialActive: true,
		});
	});

	test("starting the special again keeps the marker left behind instead of dropping a second", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.setStatus(editor.getDocument(), 5, "dead"));
		editor.apply(PlanCommands.toggleSpecial(editor.getDocument(), 5));

		expect(editor.getDocument().slots[5]?.specialActive).toBe(true);
		expect(editor.getDocument().markers).toEqual(typicalPlan().markers);
	});

	test("ending the special leaves the player's thrown subs", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.throwSub(editor.getDocument(), 5));
		editor.apply(PlanCommands.toggleSpecial(editor.getDocument(), 5));

		expect(
			editor
				.getDocument()
				.markers.filter((marker) => marker.owner === 5)
				.map((marker) => marker.kind),
		).toEqual(["sub"]);
	});

	test("ending the special removes its marker", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.toggleSpecial(editor.getDocument(), 5));

		expect(editor.getDocument().slots[5]?.specialActive).toBe(false);
		expect(
			editor.getDocument().markers.some((marker) => marker.owner === 5),
		).toBe(false);
	});

	test("is undone in one step", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.toggleSpecial(editor.getDocument(), 1));
		editor.undo();

		expect(editor.getDocument()).toEqual(typicalPlan());
	});
});

describe("PlanCommands.throwSub", () => {
	test("drops sub markers around the token, each a step further round", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));
		editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));

		const subs = editor
			.getDocument()
			.markers.filter((marker) => marker.owner === 2);
		expect(subs).toHaveLength(2);
		expect(subs.every((marker) => marker.kind === "sub")).toBe(true);
		expect(subs[0].position).not.toEqual(subs[1].position);
	});

	test("throws towards the enemy's side first", () => {
		const plan = typicalPlan();

		const [teamA] = PlanCommands.throwSub(plan, 2);
		const [teamB] = PlanCommands.throwSub(plan, 7);

		expect(teamA).toMatchObject({
			type: "addMarker",
			marker: {
				position: [
					plan.slots[2]!.position![0] + 70,
					plan.slots[2]!.position![1],
				],
			},
		});
		expect(teamB).toMatchObject({
			type: "addMarker",
			marker: {
				position: [
					plan.slots[7]!.position![0] - 70,
					plan.slots[7]!.position![1],
				],
			},
		});
	});

	test("changes nothing while the token is off the map", () => {
		const plan = typicalPlan();
		plan.slots[2] = { ...plan.slots[2]!, hidden: true };

		expect(PlanCommands.throwSub(plan, 2)).toEqual([]);
	});

	test("drops the marker within a short throw", () => {
		// .52 Gal: Splash Wall
		const plan = typicalPlan();
		plan.slots[2] = { ...plan.slots[2]!, weaponId: 50 };
		const thrower = plan.slots[2]!.position!;

		const [operation] = PlanCommands.throwSub(plan, 2);

		expect(operation).toMatchObject({ type: "addMarker" });
		const position =
			operation.type === "addMarker" ? operation.marker.position : thrower;
		expect(position[0] - thrower[0]).toBeCloseTo(
			8.88 * PlanMap.scaleOf(PlanMap.keyOfPlan(plan)),
			0,
		);
	});

	test("replaces the oldest sub marker once the player has two", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));
		editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));
		const [first, second] = editor
			.getDocument()
			.markers.filter((marker) => marker.owner === 2);
		editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));

		const subs = editor
			.getDocument()
			.markers.filter((marker) => marker.owner === 2);
		expect(subs).toHaveLength(2);
		expect(subs[0]).toEqual(second);
		expect([first.id, second.id]).not.toContain(subs[1].id);
		expect(
			Math.hypot(
				subs[1].position[0] - first.position[0],
				subs[1].position[1] - first.position[1],
			),
		).toBeGreaterThan(20);
	});

	test("lands the replacing sub away from the player's other markers", () => {
		const editor = PlanEditor.create(typicalPlan());

		for (const _ of [1, 2, 3, 4]) {
			editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));
		}

		const [older, newer] = editor
			.getDocument()
			.markers.filter((marker) => marker.owner === 2);
		expect(older.position).not.toEqual(newer.position);
	});

	test("leaves the other players' subs and the player's special marker", () => {
		const editor = PlanEditor.create(typicalPlan());

		for (const _ of [1, 2, 3]) {
			editor.apply(PlanCommands.throwSub(editor.getDocument(), 5));
		}

		const markers = editor.getDocument().markers;
		expect(markers.filter((marker) => marker.owner === 5)).toMatchObject([
			{ kind: "special" },
			{ kind: "sub" },
			{ kind: "sub" },
		]);
		expect(markers.find((marker) => marker.owner === 0)).toEqual(
			typicalPlan().markers[0],
		);
	});

	test("replacing the oldest is undone in one step", () => {
		const editor = PlanEditor.create(typicalPlan());
		editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));
		editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));
		const withTwo = editor.getDocument();

		editor.apply(PlanCommands.throwSub(editor.getDocument(), 2));
		editor.undo();

		expect(editor.getDocument()).toEqual(withTwo);
	});
});

describe("PlanCommands.switchKit", () => {
	test("switches to the next kit, ending the special and dropping the old kit's markers", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.switchKit(editor.getDocument(), 5));

		expect(editor.getDocument().slots[5]).toMatchObject({
			weaponId: 311,
			specialActive: false,
		});
		expect(
			editor.getDocument().markers.some((marker) => marker.owner === 5),
		).toBe(false);
	});
});

describe("PlanCommands.toggleHidden", () => {
	test("takes a token off the map and puts it back where it was", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(PlanCommands.toggleHidden(editor.getDocument(), 3));
		expect(editor.getDocument().slots[3]?.hidden).toBe(true);
		expect(PlanCommands.isOnMap(editor.getDocument(), 3)).toBe(false);

		editor.apply(PlanCommands.toggleHidden(editor.getDocument(), 3));
		expect(editor.getDocument()).toEqual(typicalPlan());
	});
});

describe("PlanCommands.moveMarker", () => {
	test("moves the marker, kept on the map", () => {
		const plan = typicalPlan();
		plan.slots[0] = { ...plan.slots[0]!, hidden: true };
		const editor = PlanEditor.create(plan);

		editor.apply(
			PlanCommands.moveMarker(editor.getDocument(), "mrk00001", [-40, 300.4]),
		);

		expect(editor.getDocument().markers[0].position).toEqual([0, 300]);
	});

	test("changes nothing for a removed marker", () => {
		expect(PlanCommands.moveMarker(typicalPlan(), "gone", [10, 10])).toEqual(
			[],
		);
	});

	test("keeps a thrown special within its throw", () => {
		const plan = withThrownSpecial();
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.moveMarker(plan, "booyah01", [1900, 300]));

		const thrower = plan.slots[0]!.position!;
		expect(
			distance(editor.getDocument().markers[0].position, thrower),
		).toBeCloseTo(
			PlanReach.reachOf(BOOYAH_BOMB_ID)!.maxDistance *
				PlanMap.scaleOf(PlanMap.keyOfPlan(plan)),
			0,
		);
	});

	test("keeps a thrown sub within its throw", () => {
		const plan = withThrownSub();
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.moveMarker(plan, "sprink01", [1900, 300]));

		expect(
			distance(editor.getDocument().markers[0].position, [400, 300]),
		).toBeCloseTo(subThrowDistance(plan), 0);
	});

	test("moves a thrown special anywhere within its throw", () => {
		const plan = withThrownSpecial();
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.moveMarker(plan, "booyah01", [420, 330]));

		expect(editor.getDocument().markers[0].position).toEqual([420, 330]);
	});
});

describe("PlanCommands.placePlayer thrown specials", () => {
	test("a thrown special too far from the token's new place comes along, one undo step", () => {
		const plan = withThrownSpecial();
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.placePlayer(plan, 0, [1400, 300]));

		const reach =
			PlanReach.reachOf(BOOYAH_BOMB_ID)!.maxDistance *
			PlanMap.scaleOf(PlanMap.keyOfPlan(plan));
		expect(
			distance(editor.getDocument().markers[0].position, [1400, 300]),
		).toBeCloseTo(reach, 0);
		editor.undo();
		expect(editor.getDocument().markers).toEqual(plan.markers);
	});

	test("a thrown sub too far from the token's new place comes along", () => {
		const plan = withThrownSub();
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.placePlayer(plan, 0, [1400, 300]));

		expect(
			distance(editor.getDocument().markers[0].position, [1400, 300]),
		).toBeCloseTo(subThrowDistance(plan), 0);
	});

	test("a thrown special still within the throw stays where it landed", () => {
		const plan = withThrownSpecial();
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.placePlayer(plan, 0, [420, 320]));

		expect(editor.getDocument().markers).toEqual(plan.markers);
	});
});

describe("PlanCommands.aimSpecial", () => {
	test("aims the special used from the player, as far as it reaches", () => {
		// Splattershot: Trizooka
		const plan = typicalPlan();
		plan.slots[0] = { ...plan.slots[0]!, specialActive: true };
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.aimSpecial(plan, 0, [400, -5000]));

		const reach =
			PlanReach.reachOf(TRIZOOKA_ID)!.maxDistance *
			PlanMap.scaleOf(PlanMap.keyOfPlan(plan));
		expect(editor.getDocument().slots[0]?.specialAim).toEqual([
			0,
			-Math.round(reach),
		]);
	});

	test("changes nothing out of special", () => {
		expect(PlanCommands.aimSpecial(typicalPlan(), 0, [400, 0])).toEqual([]);
	});
});

function withThrownSub() {
	// Aerospray RG: Sprinkler
	const plan = withThrownSpecial();
	plan.markers = [
		{ id: "sprink01", kind: "sub", owner: 0, position: [450, 300] },
	];

	return plan;
}

function subThrowDistance(plan: PlanDocument.PlanDocument) {
	return 17.12 * PlanMap.scaleOf(PlanMap.keyOfPlan(plan));
}

function withThrownSpecial() {
	// Aerospray RG: Booyah Bomb
	const plan = typicalPlan();
	plan.slots[0] = {
		...PlanDocument.newPlayer(31),
		position: [400, 300],
		specialActive: true,
	};
	plan.markers = [
		{ id: "booyah01", kind: "special", owner: 0, position: [450, 300] },
	];

	return plan;
}

describe("PlanCommands.moveDrawings", () => {
	test("moves every drawing by the same delta from where they were", () => {
		const plan = typicalPlan();
		const editor = PlanEditor.create(plan);
		const originals = plan.drawings.filter((drawing) =>
			["rect0001", "text0001"].includes(drawing.id),
		);

		editor.apply(
			PlanCommands.moveDrawings(plan, originals, [10.4, -20], DRAWING_AREA),
		);
		editor.apply(
			PlanCommands.moveDrawings(plan, originals, [30, 40], DRAWING_AREA),
		);

		const moved = editor
			.getDocument()
			.drawings.filter((drawing) => originals.includes(drawing) === false)
			.filter((drawing) => ["rect0001", "text0001"].includes(drawing.id));
		expect(moved).toMatchObject([
			{ from: [910, 460], to: [1070, 600] },
			{ position: [930, 420] },
		]);
	});

	test("a move the area's edge stops entirely leaves no undo step", () => {
		const plan = typicalPlan();
		const editor = PlanEditor.create(plan);
		const originals = plan.drawings.filter(
			(drawing) => drawing.id === "rect0001",
		);
		editor.apply(
			PlanCommands.moveDrawings(plan, originals, [0, -1000], DRAWING_AREA),
		);
		const atEdge = editor.getDocument();
		const undoneOnce = () => {
			editor.undo();
			return editor.getDocument();
		};

		editor.beginGroup();
		editor.apply(
			PlanCommands.moveDrawings(
				atEdge,
				atEdge.drawings.filter((drawing) => drawing.id === "rect0001"),
				[0, -50],
				DRAWING_AREA,
			),
		);
		editor.endGroup();

		expect(editor.getDocument()).toBe(atEdge);
		expect(undoneOnce()).toEqual(plan);
	});

	test("stops the drawings at the area's edge, keeping their arrangement", () => {
		const plan = typicalPlan();
		const originals = plan.drawings.filter((drawing) =>
			["rect0001", "text0001"].includes(drawing.id),
		);

		const operations = PlanCommands.moveDrawings(
			plan,
			originals,
			[0, -1000],
			DRAWING_AREA,
		);

		expect(operations).toEqual([
			{
				type: "updateDrawing",
				id: "rect0001",
				patch: { from: [880, 40], to: [1040, 180] },
			},
			{ type: "updateDrawing", id: "text0001", patch: { position: [900, 0] } },
		]);
	});
});

describe("PlanCommands.moveDrawings past the map", () => {
	test("moves drawings off the map's bounds, within the area they are kept in", () => {
		const plan = PlanDocument.empty({ stageId: CUTOUT_STAGE_ID, mode: "SZ" });
		const line: PlanDocument.PlanDrawing = {
			id: "line",
			type: "line",
			color: "#ffffff",
			size: "M",
			from: [500, 200],
			to: [700, 200],
		};
		plan.drawings = [line];

		expect(
			PlanCommands.moveDrawings(plan, [line], [-450, -500], {
				x: 100,
				y: 10,
				width: 1000,
				height: 800,
			}),
		).toEqual([
			{
				type: "updateDrawing",
				id: "line",
				patch: { from: [100, 10], to: [300, 10] },
			},
		]);
	});
});

describe("PlanCommands.reorderDrawings", () => {
	const idsOf = (document: PlanDocument.PlanDocument) =>
		document.drawings.map((drawing) => drawing.id);
	const plan = () => ({
		...PlanDocument.empty({ stageId: 0, mode: "SZ" }),
		drawings: ["a", "b", "c", "d"].map(
			(id): PlanDocument.PlanDrawing => ({
				id,
				type: "line",
				color: "#ffffff",
				size: "M",
				from: [0, 0],
				to: [10, 10],
			}),
		),
	});

	test.each([
		{ ids: ["b"], place: "front" as const, expected: ["a", "c", "d", "b"] },
		{ ids: ["c"], place: "back" as const, expected: ["c", "a", "b", "d"] },
		{
			ids: ["c", "a"],
			place: "front" as const,
			expected: ["b", "d", "a", "c"],
		},
		{
			ids: ["d", "b"],
			place: "back" as const,
			expected: ["b", "d", "a", "c"],
		},
	])(
		"$place $ids → $expected, undone in one step",
		({ ids, place, expected }) => {
			const editor = PlanEditor.create(plan());

			editor.apply(
				PlanCommands.reorderDrawings(editor.getDocument(), ids, place),
			);
			expect(idsOf(editor.getDocument())).toEqual(expected);

			editor.undo();
			expect(editor.getDocument()).toEqual(plan());
		},
	);

	test.each([
		{ ids: ["c", "d"], place: "front" as const },
		{ ids: ["a"], place: "back" as const },
		{ ids: ["gone"], place: "front" as const },
	])(
		"changes nothing when $ids already are at the $place",
		({ ids, place }) => {
			expect(PlanCommands.reorderDrawings(plan(), ids, place)).toEqual([]);
		},
	);
});

describe("PlanCommands.styleDrawings", () => {
	test("restyles only the drawings that differ", () => {
		const plan = typicalPlan();

		expect(
			PlanCommands.styleDrawings(plan, ["rect0001", "arrow000", "gone"], {
				color: "#ffffff",
				size: "S",
			}),
		).toEqual([
			{
				type: "updateDrawing",
				id: "arrow000",
				patch: { color: "#ffffff", size: "S" },
			},
		]);
	});
});

describe("PlanCommands.styleDrawings line style", () => {
	test("dashes the lined drawings, leaving texts and those already dashed", () => {
		const plan = typicalPlan();

		expect(
			PlanCommands.styleDrawings(plan, ["arrow000", "arrow004", "text0001"], {
				lineStyle: "dashed",
			}),
		).toEqual([
			{
				type: "updateDrawing",
				id: "arrow000",
				patch: { lineStyle: "dashed" },
			},
		]);
	});

	test("makes a dotted stroke solid again, undone in one step", () => {
		const plan = typicalPlan();
		const editor = PlanEditor.create(plan);

		editor.apply(
			PlanCommands.styleDrawings(plan, ["stroke05"], { lineStyle: "solid" }),
		);
		expect(
			editor
				.getDocument()
				.drawings.find((drawing) => drawing.id === "stroke05"),
		).not.toHaveProperty("lineStyle", "dotted");

		editor.undo();
		expect(editor.getDocument()).toEqual(plan);
	});
});

describe("PlanCommands.bendArrow", () => {
	const plan = () => ({
		...PlanDocument.empty({ stageId: 0, mode: "SZ" }),
		drawings: [
			{
				id: "arrow",
				type: "arrow",
				color: "#ffffff",
				size: "M",
				from: [100, 100],
				to: [500, 100],
			},
			{
				id: "line",
				type: "line",
				color: "#ffffff",
				size: "M",
				from: [100, 100],
				to: [500, 100],
			},
		] satisfies PlanDocument.PlanDrawing[],
	});

	test.each<{
		why: string;
		point: PlanDocument.Point;
		bend: number | undefined;
	}>([
		{ why: "right of its way", point: [300, 160.4], bend: 60 },
		{ why: "left of its way", point: [200, 40], bend: -60 },
		{
			why: "near the straight line, straightened",
			point: [300, 108],
			bend: undefined,
		},
	])("bends the arrow towards a point $why", ({ point, bend }) => {
		expect(PlanCommands.bendArrow(plan(), "arrow", point)).toEqual([
			{ type: "updateDrawing", id: "arrow", patch: { bend } },
		]);
	});

	test("bends nothing but arrows", () => {
		expect(PlanCommands.bendArrow(plan(), "line", [300, 200])).toEqual([]);
	});
});

describe("PlanCommands.moveDrawingEnd", () => {
	const plan = () => {
		const document = PlanDocument.empty({ stageId: 0, mode: "SZ" });
		document.slots[0] = {
			...PlanDocument.newPlayer(40),
			position: [700, 300],
		};
		document.slots[1] = {
			...PlanDocument.newPlayer(40),
			position: [100, 100],
		};
		document.drawings = [
			{
				id: "arrow",
				type: "arrow",
				color: "#ffffff",
				size: "M",
				from: [100, 100],
				to: [500, 100],
				fromPiece: { type: "player", slot: 1 },
			},
			{
				id: "line",
				type: "line",
				color: "#ffffff",
				size: "M",
				from: [100, 100],
				to: [500, 100],
			},
		];
		return document;
	};
	const arrowOf = (document: PlanDocument.PlanDocument) =>
		document.drawings.find((drawing) => drawing.id === "arrow");

	test("attaches an arrow's end let go on a token to it, from its middle", () => {
		const editor = PlanEditor.create(plan());

		editor.apply(
			PlanCommands.moveDrawingEnd(
				editor.getDocument(),
				"arrow",
				"to",
				[710, 290],
				DRAWING_AREA,
			),
		);

		expect(arrowOf(editor.getDocument())).toMatchObject({
			to: [700, 300],
			toPiece: { type: "player", slot: 0 },
		});
	});

	test("lets go of the piece when the end is moved off it", () => {
		const editor = PlanEditor.create(plan());

		editor.apply(
			PlanCommands.moveDrawingEnd(
				editor.getDocument(),
				"arrow",
				"from",
				[300.4, 400],
				DRAWING_AREA,
			),
		);

		const arrow = arrowOf(editor.getDocument());
		expect(arrow).toMatchObject({ from: [300, 400] });
		expect(arrow).not.toHaveProperty("fromPiece", expect.anything());
	});

	test("doesn't attach both ends to the same piece", () => {
		const editor = PlanEditor.create(plan());

		editor.apply(
			PlanCommands.moveDrawingEnd(
				editor.getDocument(),
				"arrow",
				"to",
				[105, 100],
				DRAWING_AREA,
			),
		);

		expect(arrowOf(editor.getDocument())).toMatchObject({
			to: [105, 100],
			toPiece: undefined,
		});
	});

	test("keeps the moved end in the area", () => {
		expect(
			PlanCommands.moveDrawingEnd(plan(), "line", "to", [2500.4, -40], {
				x: 10,
				y: 10,
				width: 1900,
				height: 1060,
			}),
		).toEqual([
			{ type: "updateDrawing", id: "line", patch: { to: [1910, 10] } },
		]);
	});

	test("moves a line's end without attaching it", () => {
		expect(
			PlanCommands.moveDrawingEnd(
				plan(),
				"line",
				"to",
				[700, 300],
				DRAWING_AREA,
			),
		).toEqual([
			{ type: "updateDrawing", id: "line", patch: { to: [700, 300] } },
		]);
	});
});

describe("PlanCommands.moveDrawings attached arrows", () => {
	test("keeps a bent arrow's curve where it was, moved by the delta", () => {
		const document = PlanDocument.empty({ stageId: 0, mode: "SZ" });
		document.slots[0] = { ...PlanDocument.newPlayer(40), position: [200, 300] };
		document.slots[4] = { ...PlanDocument.newPlayer(40), position: [800, 300] };
		const arrow: PlanDocument.ArrowDrawing = {
			id: "arrow",
			type: "arrow",
			color: "#ffffff",
			size: "M",
			from: [200, 300],
			to: [800, 300],
			bend: 150,
			fromPiece: { type: "player", slot: 0 },
			toPiece: { type: "player", slot: 4 },
		};
		document.drawings = [arrow];
		const middleBefore = PlanArrows.middleOf(document, arrow);
		const editor = PlanEditor.create(document);

		editor.apply(
			PlanCommands.moveDrawings(document, [arrow], [10, 20], DRAWING_AREA),
		);

		const moved = editor.getDocument().drawings[0];
		if (moved.type !== "arrow") throw new Error("not an arrow");
		const [x, y] = PlanArrows.middleOf(editor.getDocument(), moved);
		expect(moved.fromPiece).toBeUndefined();
		expect(Math.abs(x - (middleBefore[0] + 10))).toBeLessThanOrEqual(1);
		expect(Math.abs(y - (middleBefore[1] + 20))).toBeLessThanOrEqual(1);
	});

	test("lets go of the pieces where the arrow is drawn and moves it from there", () => {
		const document = PlanDocument.empty({ stageId: 0, mode: "SZ" });
		document.slots[0] = { ...PlanDocument.newPlayer(40), position: [200, 300] };
		const arrow: PlanDocument.ArrowDrawing = {
			id: "arrow",
			type: "arrow",
			color: "#ffffff",
			size: "M",
			from: [0, 0],
			to: [600, 300],
			fromPiece: { type: "player", slot: 0 },
		};
		document.drawings = [arrow];

		expect(
			PlanCommands.moveDrawings(document, [arrow], [10, 20], DRAWING_AREA),
		).toEqual([
			{
				type: "updateDrawing",
				id: "arrow",
				patch: {
					from: [248, 320],
					to: [610, 320],
					bend: undefined,
					fromPiece: undefined,
					toPiece: undefined,
				},
			},
		]);
	});
});

describe("PlanCommands.removeDrawings", () => {
	test("removes the drawings as one undo step", () => {
		const editor = PlanEditor.create(typicalPlan());

		editor.apply(
			PlanCommands.removeDrawings(editor.getDocument(), [
				"rect0001",
				"text0001",
				"gone",
			]),
		);
		expect(
			editor.getDocument().drawings.map((drawing) => drawing.id),
		).not.toContain("rect0001");

		editor.undo();
		expect(editor.getDocument()).toEqual(typicalPlan());
	});
});

describe("PlanCommands.setText", () => {
	test("sets the text of a label", () => {
		expect(PlanCommands.setText(typicalPlan(), "text0001", "go")).toEqual([
			{ type: "updateDrawing", id: "text0001", patch: { text: "go" } },
		]);
	});

	test("removes a label left blank", () => {
		expect(PlanCommands.setText(typicalPlan(), "text0001", "  ")).toEqual([
			{ type: "removeDrawing", id: "text0001" },
		]);
	});

	test("changes nothing for the same text or a drawing that isn't a label", () => {
		const plan = typicalPlan();

		expect(
			PlanCommands.setText(plan, "text0001", "push left after the wipe"),
		).toEqual([]);
		expect(PlanCommands.setText(plan, "rect0001", "x")).toEqual([]);
	});
});

describe("PlanCommands.resizeShape", () => {
	test("spans the shape over the box, kept in the area", () => {
		expect(
			PlanCommands.resizeShape(
				typicalPlan(),
				"rect0001",
				{ x: -10.2, y: 20.6, width: 100, height: 50 },
				DRAWING_AREA,
			),
		).toEqual([
			{
				type: "updateDrawing",
				id: "rect0001",
				patch: { from: [0, 21], to: [90, 71] },
			},
		]);
	});

	test("changes nothing for a drawing that isn't a rectangle or an ellipse", () => {
		expect(
			PlanCommands.resizeShape(
				typicalPlan(),
				"arrow000",
				{ x: 0, y: 0, width: 10, height: 10 },
				DRAWING_AREA,
			),
		).toEqual([]);
	});
});

describe("PlanCommands.scaleText", () => {
	test.each([
		{ scale: 2, expected: 2 },
		{ scale: 0.01, expected: PlanDocument.TEXT_SCALE_LIMITS.min },
		{ scale: 100, expected: PlanDocument.TEXT_SCALE_LIMITS.max },
	])("scales a label by $scale to $expected", ({ scale, expected }) => {
		expect(
			PlanCommands.scaleText(
				typicalPlan(),
				"text0001",
				{ position: [10, 20], scale },
				DRAWING_AREA,
			),
		).toEqual([
			{
				type: "updateDrawing",
				id: "text0001",
				patch: { position: [10, 20], scale: expected },
			},
		]);
	});
});

function distance([ax, ay]: PlanDocument.Point, [bx, by]: PlanDocument.Point) {
	return Math.hypot(ax - bx, ay - by);
}

describe("PlanCommands.cycleZone", () => {
	test("goes from neutral to team A to team B and back to neutral", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 3, mode: "SZ" }),
		);
		const owners: Array<Record<string, PlanDocument.TeamIndex> | null> = [];
		for (let click = 0; click < 3; click++) {
			editor.apply(PlanCommands.cycleZone(editor.getDocument(), "1"));
			const { objective } = editor.getDocument();
			owners.push(objective.mode === "SZ" ? objective.zones : null);
		}

		expect(owners).toEqual([{ "1": 0 }, { "1": 1 }, {}]);
	});

	test("leaves the other zones as they are", () => {
		const plan = PlanDocument.empty({ stageId: 3, mode: "SZ" });
		plan.objective = { mode: "SZ", zones: { "0": 1 } };

		expect(PlanCommands.cycleZone(plan, "1")).toEqual([
			{
				type: "updateObjective",
				patch: { mode: "SZ", zones: { "0": 1, "1": 0 } },
			},
		]);
	});

	test("does nothing outside Splat Zones", () => {
		expect(
			PlanCommands.cycleZone(
				PlanDocument.empty({ stageId: 3, mode: "TC" }),
				"0",
			),
		).toEqual([]);
	});

	test("is undone in one step", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 3, mode: "SZ" }),
		);
		editor.apply(PlanCommands.cycleZone(editor.getDocument(), "0"));
		editor.undo();

		expect(editor.getDocument().objective).toEqual({ mode: "SZ", zones: {} });
	});
});

describe("PlanCommands.takeInkedZones", () => {
	/** Two zones of 16 ink cells each: cells 2–5 and cells 10–13 of rows 2–5. */
	const AREAS: PlanDocument.Point[][] = [
		[
			[40, 40],
			[120, 40],
			[120, 120],
			[40, 120],
		],
		[
			[200, 40],
			[280, 40],
			[280, 120],
			[200, 120],
		],
	];
	/** A plan with the ink of a value over the rows 2–5 of the columns. */
	const inkedPlan = (
		columns: number[],
		value: PlanDocument.InkCell,
		zones: Record<string, PlanDocument.TeamIndex> = {},
	) => {
		const plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });
		plan.objective = { mode: "SZ", zones };
		for (const column of columns) {
			for (let row = 2; row <= 5; row++) {
				plan.ink[row * PlanDocument.INK_GRID.columns + column] = value;
			}
		}
		return plan;
	};
	const zonesAfter = (
		plan: PlanDocument.PlanDocument,
		team: PlanDocument.TeamIndex,
		inkBefore: PlanDocument.InkCell[] = PlanDocument.empty({
			stageId: 0,
			mode: "SZ",
		}).ink,
	) => {
		const editor = PlanEditor.create(plan);
		editor.apply(
			PlanCommands.takeInkedZones(plan, { areas: AREAS, team, inkBefore }),
		);
		const { objective } = editor.getDocument();
		return objective.mode === "SZ" ? objective.zones : null;
	};

	test.each([
		{ why: "half of a zone", columns: [2, 3], zones: { "0": 0 } },
		{ why: "less than half of it", columns: [2], zones: {} },
		{
			why: "both zones",
			columns: [2, 3, 4, 11, 12, 13],
			zones: { "0": 0, "1": 0 },
		},
	])(
		"a team's ink over $why takes what it covers at least half of",
		({ columns, zones }) => {
			expect(zonesAfter(inkedPlan(columns, 1), 0)).toEqual(zones);
		},
	);

	test("takes a zone from the other team, leaving the other zones as they are", () => {
		const plan = inkedPlan([2, 3, 4], 2, { "0": 0, "1": 0 });

		expect(zonesAfter(plan, 1)).toEqual({ "0": 1, "1": 0 });
	});

	test("leaves a zone the stroke under way added no ink to, however much is on it", () => {
		const plan = inkedPlan([2, 3, 4], 1);

		expect(zonesAfter(plan, 0, plan.ink)).toEqual({});
	});

	test("goes by the ink of the team alone", () => {
		expect(zonesAfter(inkedPlan([2, 3, 4], 2), 0)).toEqual({});
	});

	test("does nothing outside Splat Zones or when the team has the zones already", () => {
		const taken = inkedPlan([2, 3, 4], 1, { "0": 0 });
		const elsewhere = PlanDocument.empty({ stageId: 0, mode: "RM" });

		expect(
			PlanCommands.takeInkedZones(taken, {
				areas: AREAS,
				team: 0,
				inkBefore: PlanDocument.empty({ stageId: 0, mode: "SZ" }).ink,
			}),
		).toEqual([]);
		expect(
			PlanCommands.takeInkedZones(elsewhere, {
				areas: AREAS,
				team: 0,
				inkBefore: elsewhere.ink,
			}),
		).toEqual([]);
	});
});

describe("PlanCommands.toggleCheckpoint", () => {
	test.each(["TC", "RM"] as const)(
		"clears a %s checkpoint and takes that back on the next go",
		(mode) => {
			const editor = PlanEditor.create(
				PlanDocument.empty({ stageId: 3, mode }),
			);
			const cleared = () => {
				const { objective } = editor.getDocument();
				return objective.mode === mode ? objective.clearedCheckpoints : null;
			};

			editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "0-1"));
			editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "1-0"));
			expect(cleared()).toEqual(["0-1", "1-0"]);

			editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "0-1"));
			expect(cleared()).toEqual(["1-0"]);
		},
	);

	test("a team's Rainmaker checkpoints go together: another of a cleared team's takes the clearing back", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 3, mode: "RM" }),
		);
		const cleared = () => {
			const { objective } = editor.getDocument();
			return objective.mode === "RM" ? objective.clearedCheckpoints : null;
		};
		editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "0-0"));
		editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "1-1"));

		editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "0-1"));

		expect(cleared()).toEqual(["1-1"]);
	});

	test("Tower Control checkpoints are cleared one by one", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 3, mode: "TC" }),
		);
		editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "0-0"));

		editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "0-1"));

		expect(editor.getDocument().objective).toMatchObject({
			clearedCheckpoints: ["0-0", "0-1"],
		});
	});

	test("leaves the rest of the objective as it is", () => {
		const plan = PlanDocument.empty({ stageId: 3, mode: "TC" });
		plan.objective = {
			mode: "TC",
			clearedCheckpoints: [],
			tower: 0.7,
			riders: [],
		};
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "0-0"));

		expect(editor.getDocument().objective).toEqual({
			mode: "TC",
			clearedCheckpoints: ["0-0"],
			tower: 0.7,
			riders: [],
		});
	});

	test.each(["TW", "SZ", "CB"] as const)("does nothing in %s", (mode) => {
		expect(
			PlanCommands.toggleCheckpoint(
				PlanDocument.empty({ stageId: 3, mode }),
				"0-0",
			),
		).toEqual([]);
	});
});

describe("PlanCommands.moveTower", () => {
	const towerOf = (document: PlanDocument.PlanDocument) =>
		document.objective.mode === "TC" ? document.objective.tower : undefined;

	test("puts the tower at a place on its track, and back where it starts", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 3, mode: "TC" }),
		);

		editor.apply(PlanCommands.moveTower(editor.getDocument(), 0.25));
		expect(towerOf(editor.getDocument())).toBe(0.25);

		editor.apply(PlanCommands.moveTower(editor.getDocument(), null));
		expect(towerOf(editor.getDocument())).toBeNull();
	});

	test.each([
		{ why: "before the track's start", place: -0.2, tower: 0 },
		{ why: "past its end", place: 1.3, tower: 1 },
	])("keeps a place $why on the track", ({ place, tower }) => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 3, mode: "TC" }),
		);

		editor.apply(PlanCommands.moveTower(editor.getDocument(), place));

		expect(towerOf(editor.getDocument())).toBe(tower);
	});

	test("clears the checkpoints the tower got past, the ones cleared before staying so", () => {
		const plan = PlanDocument.empty({ stageId: 3, mode: "TC" });
		plan.objective = {
			mode: "TC",
			clearedCheckpoints: ["1-0"],
			tower: null,
			riders: [],
		};
		const editor = PlanEditor.create(plan);

		editor.apply(
			PlanCommands.moveTower(editor.getDocument(), 0.8, {
				passedCheckpoints: ["0-0", "1-0", "0-1"],
			}),
		);

		expect(editor.getDocument().objective).toEqual({
			mode: "TC",
			clearedCheckpoints: ["1-0", "0-0", "0-1"],
			tower: 0.8,
			riders: [],
		});
		editor.undo();
		expect(editor.getDocument().objective).toEqual(plan.objective);
	});

	test("does nothing when the tower is there already or outside Tower Control", () => {
		const plan = PlanDocument.empty({ stageId: 3, mode: "TC" });

		expect(PlanCommands.moveTower(plan, null)).toEqual([]);
		expect(
			PlanCommands.moveTower(
				PlanDocument.empty({ stageId: 3, mode: "RM" }),
				0.5,
			),
		).toEqual([]);
	});
});

describe("PlanCommands.moveTower with players on the tower", () => {
	const SHIFT: PlanDocument.Point = [30, -20];

	test("moves the riders' tokens by the tower's shift, the others staying, in one undo step", () => {
		const plan = towerPlan([1, 2]);
		const editor = PlanEditor.create(plan);

		editor.apply(
			PlanCommands.moveTower(editor.getDocument(), 0.4, { shift: SHIFT }),
		);

		const slots = editor.getDocument().slots;
		expect(slots[1]?.position).toEqual(shifted(plan.slots[1]!.position!));
		expect(slots[2]?.position).toEqual(shifted(plan.slots[2]!.position!));
		expect(slots[3]?.position).toEqual(plan.slots[3]!.position);
		editor.undo();
		expect(editor.getDocument()).toEqual(plan);
	});

	test("leaves a rider whose token is off the map where it is", () => {
		const plan = towerPlan([1]);
		plan.slots[1] = { ...plan.slots[1]!, hidden: true };

		const operations = PlanCommands.moveTower(plan, 0.4, { shift: SHIFT });

		expect(operations.map((operation) => operation.type)).toEqual([
			"updateObjective",
		]);
	});

	test("moves nobody when the tower doesn't move", () => {
		expect(
			PlanCommands.moveTower(towerPlan([1]), 0.3, { shift: SHIFT }),
		).toEqual([]);
	});

	test("a rider's thrown special too far after the shift comes along, other players' markers staying, one undo step", () => {
		const plan: PlanDocument.PlanDocument = {
			...withThrownSpecial(),
			objective: {
				mode: "TC",
				clearedCheckpoints: [],
				tower: 0.3,
				riders: [0],
			},
		};
		plan.markers = [
			...plan.markers,
			{ id: "sub00001", kind: "sub", owner: 1, position: [520, 410] },
		];
		const editor = PlanEditor.create(plan);

		editor.apply(
			PlanCommands.moveTower(editor.getDocument(), 0.4, { shift: [1000, 0] }),
		);

		const reach =
			PlanReach.reachOf(BOOYAH_BOMB_ID)!.maxDistance *
			PlanMap.scaleOf(PlanMap.keyOfPlan(plan));
		const [special, sub] = editor.getDocument().markers;
		expect(distance(special.position, [1400, 300])).toBeCloseTo(reach, 0);
		expect(sub).toEqual(plan.markers[1]);
		editor.undo();
		expect(editor.getDocument()).toEqual(plan);
	});

	test("small shifts add up exactly, so riders don't drift from the tower over a long drag", () => {
		const plan = towerPlan([1]);
		const editor = PlanEditor.create(plan);
		const [startX, startY] = plan.slots[1]!.position!;

		for (let step = 1; step <= 10; step++) {
			editor.apply(
				PlanCommands.moveTower(editor.getDocument(), 0.3 + step / 100, {
					shift: [0.4, 0.4],
				}),
			);
		}

		const [x, y] = editor.getDocument().slots[1]!.position!;
		expect(x).toBeCloseTo(startX + 4, 6);
		expect(y).toBeCloseTo(startY + 4, 6);
	});

	test("keeps a rider shifted past the map's edge on the map", () => {
		const plan = towerPlan([1]);

		const editor = PlanEditor.create(plan);
		editor.apply(
			PlanCommands.moveTower(editor.getDocument(), 0.4, { shift: [-5000, 0] }),
		);

		expect(editor.getDocument().slots[1]?.position).toEqual([
			PlanMap.boundsOfPlan(plan).x,
			plan.slots[1]!.position![1],
		]);
	});

	function shifted([x, y]: PlanDocument.Point): PlanDocument.Point {
		return [x + SHIFT[0], y + SHIFT[1]];
	}
});

describe("PlanCommands.toggleTowerRider", () => {
	const ridersOf = (document: PlanDocument.PlanDocument) =>
		PlanDocument.towerRiders(document);

	test("puts the player on the tower, and off it again", () => {
		const editor = PlanEditor.create(towerPlan([2]));

		editor.apply(PlanCommands.toggleTowerRider(editor.getDocument(), 5, TOWER));
		expect(ridersOf(editor.getDocument())).toEqual([2, 5]);

		editor.apply(PlanCommands.toggleTowerRider(editor.getDocument(), 2, TOWER));
		expect(ridersOf(editor.getDocument())).toEqual([5]);
	});

	test("snaps the token to the seat beside the tower nearest to where it was, in one undo step", () => {
		const plan = towerPlan();
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.toggleTowerRider(editor.getDocument(), 1, TOWER));

		// the inner ring's upper left seat, the token coming from the upper left
		expect(editor.getDocument().slots[1]?.position).toEqual([850, 571]);
		editor.undo();
		expect(editor.getDocument()).toEqual(plan);
	});

	test("seats the players side by side, the inner ring first, never on another token", () => {
		const editor = PlanEditor.create(towerPlan());
		const slots = [0, 1, 2, 3, 4, 5, 7] as const;

		for (const slot of slots) {
			editor.apply(
				PlanCommands.toggleTowerRider(editor.getDocument(), slot, TOWER),
			);
		}

		const seats = slots.map(
			(slot) => editor.getDocument().slots[slot]!.position!,
		);
		for (const [index, seat] of seats.entries()) {
			for (const other of seats.slice(index + 1)) {
				expect(distance(seat, other)).toBeGreaterThanOrEqual(50);
			}
		}
		const fromTower = seats.map((seat) => Math.round(distance(seat, TOWER)));
		expect(fromTower.filter((radius) => radius === 58)).toHaveLength(6);
		expect(fromTower.filter((radius) => radius === 116)).toHaveLength(1);
	});

	test("brings a dead player back to normal status, keeping a special going", () => {
		const editor = PlanEditor.create(towerPlan());

		editor.apply(PlanCommands.toggleTowerRider(editor.getDocument(), 6, TOWER));
		editor.apply(PlanCommands.toggleTowerRider(editor.getDocument(), 5, TOWER));

		expect(editor.getDocument().slots[6]?.status).toBe("normal");
		expect(editor.getDocument().slots[5]?.specialActive).toBe(true);
	});

	test.each([
		{ why: "outside Tower Control", plan: () => typicalPlan() },
		{
			why: "while the token is hidden",
			plan: () => {
				const plan = towerPlan();
				plan.slots[1] = { ...plan.slots[1]!, hidden: true };
				return plan;
			},
		},
		{
			why: "for an empty slot",
			plan: () => {
				const plan = towerPlan();
				plan.slots[1] = null;
				return plan;
			},
		},
	])("does nothing $why", ({ plan }) => {
		expect(PlanCommands.toggleTowerRider(plan(), 1, TOWER)).toEqual([]);
	});
});

describe("PlanCommands.rideTower", () => {
	test("a player on the tower already changes seats, to the one nearest the point", () => {
		const editor = PlanEditor.create(towerPlan());
		editor.apply(
			PlanCommands.rideTower(editor.getDocument(), 1, { tower: TOWER }),
		);

		editor.apply(
			PlanCommands.rideTower(editor.getDocument(), 1, {
				tower: TOWER,
				near: [TOWER[0], TOWER[1] + 10],
			}),
		);

		expect(editor.getDocument().slots[1]?.position).toEqual([900, 658]);
		expect(PlanDocument.towerRiders(editor.getDocument())).toEqual([1]);
	});
});

describe("Getting off the tower", () => {
	test.each([
		{
			why: "dead",
			command: (plan: PlanDocument.PlanDocument) =>
				PlanCommands.setStatus(plan, 1, "dead"),
		},
		{
			why: "sharking",
			command: (plan: PlanDocument.PlanDocument) =>
				PlanCommands.setStatus(plan, 1, "sharking"),
		},
		{
			why: "jumping",
			command: (plan: PlanDocument.PlanDocument) =>
				PlanCommands.setStatus(plan, 1, "jumping"),
		},
		{
			why: "hidden",
			command: (plan: PlanDocument.PlanDocument) =>
				PlanCommands.toggleHidden(plan, 1),
		},
		{
			why: "the slot emptied",
			command: (plan: PlanDocument.PlanDocument) =>
				PlanCommands.emptySlot(plan, 1),
		},
	])("a player gets off the tower when $why", ({ command }) => {
		const editor = PlanEditor.create(towerPlan([1, 2]));

		editor.apply(command(editor.getDocument()));

		expect(PlanDocument.towerRiders(editor.getDocument())).toEqual([2]);
	});

	test("switching the mode takes everyone off the tower", () => {
		const editor = PlanEditor.create(towerPlan([1, 2]));

		editor.apply(PlanCommands.switchMode(editor.getDocument(), "SZ"));
		editor.apply(PlanCommands.switchMode(editor.getDocument(), "TC"));

		expect(PlanDocument.towerRiders(editor.getDocument())).toEqual([]);
	});
});

function towerPlan(
	riders: PlanDocument.SlotIndex[] = [],
): PlanDocument.PlanDocument {
	return {
		...typicalPlan(),
		objective: { mode: "TC", clearedCheckpoints: [], tower: 0.3, riders },
	};
}

describe("PlanCommands.moveRainmaker", () => {
	const rainmakerOf = (document: PlanDocument.PlanDocument) =>
		document.objective.mode === "RM" ? document.objective.rainmaker : undefined;

	test("drops the Rainmaker at a point, and puts it back where it starts", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 3, mode: "RM" }),
		);

		editor.apply(PlanCommands.moveRainmaker(editor.getDocument(), [900, 500]));
		expect(rainmakerOf(editor.getDocument())).toEqual({ position: [900, 500] });

		editor.apply(PlanCommands.moveRainmaker(editor.getDocument(), null));
		expect(rainmakerOf(editor.getDocument())).toBeNull();
	});

	test("keeps a point off the map on it", () => {
		const plan = PlanDocument.empty({ stageId: 3, mode: "RM" });
		const bounds = PlanMap.boundsOfPlan(plan);
		const editor = PlanEditor.create(plan);

		editor.apply(
			PlanCommands.moveRainmaker(editor.getDocument(), [-50, bounds.y + 10.4]),
		);

		expect(rainmakerOf(editor.getDocument())).toEqual({
			position: [bounds.x, bounds.y + 10],
		});
	});

	test("takes the Rainmaker from the player carrying it", () => {
		const plan = PlanDocument.empty({ stageId: 3, mode: "RM" });
		plan.objective = {
			mode: "RM",
			clearedCheckpoints: ["0-0"],
			rainmaker: { carrier: 2 },
		};
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.moveRainmaker(editor.getDocument(), [900, 500]));

		expect(editor.getDocument().objective).toEqual({
			mode: "RM",
			clearedCheckpoints: ["0-0"],
			rainmaker: { position: [900, 500] },
		});
	});

	test("does nothing when the Rainmaker is there already or outside Rainmaker", () => {
		const plan = PlanDocument.empty({ stageId: 3, mode: "RM" });
		plan.objective = {
			mode: "RM",
			clearedCheckpoints: [],
			rainmaker: { position: [900, 500] },
		};

		expect(PlanCommands.moveRainmaker(plan, [900, 500])).toEqual([]);
		expect(
			PlanCommands.moveRainmaker(
				PlanDocument.empty({ stageId: 3, mode: "TC" }),
				[900, 500],
			),
		).toEqual([]);
	});
});

describe("PlanCommands.toggleRainmaker", () => {
	const rainmakerPlan = (
		rainmaker: PlanDocument.RainmakerState = null,
	): PlanDocument.PlanDocument => ({
		...typicalPlan(),
		objective: { mode: "RM", clearedCheckpoints: ["0-0"], rainmaker },
	});
	const carrierOf = (document: PlanDocument.PlanDocument) =>
		PlanDocument.rainmakerCarrier(document);

	test("gives the Rainmaker to the player, taking it from whoever carried it", () => {
		const editor = PlanEditor.create(rainmakerPlan({ carrier: 0 }));

		editor.apply(PlanCommands.toggleRainmaker(editor.getDocument(), 2));

		expect(editor.getDocument().objective).toEqual({
			mode: "RM",
			clearedCheckpoints: ["0-0"],
			rainmaker: { carrier: 2 },
		});
	});

	test("drops the Rainmaker where the player carrying it stands", () => {
		const editor = PlanEditor.create(rainmakerPlan({ carrier: 2 }));

		editor.apply(PlanCommands.toggleRainmaker(editor.getDocument(), 2));

		expect(editor.getDocument().objective).toMatchObject({
			rainmaker: { position: editor.getDocument().slots[2]!.position },
		});
	});

	test.each([
		{ why: "dead", slot: 6, patch: { status: "normal" } },
		{ why: "in special", slot: 5, patch: { specialActive: false } },
	] as const)(
		"taking the Rainmaker brings the player back to carrying it: $why",
		({ slot, patch }) => {
			const editor = PlanEditor.create(rainmakerPlan());

			editor.apply(PlanCommands.toggleRainmaker(editor.getDocument(), slot));

			expect(carrierOf(editor.getDocument())).toBe(slot);
			expect(editor.getDocument().slots[slot]).toMatchObject(patch);
		},
	);

	test("does nothing outside Rainmaker or for a token off the map", () => {
		const hidden = rainmakerPlan();
		hidden.slots[1] = { ...hidden.slots[1]!, hidden: true };

		expect(PlanCommands.toggleRainmaker(typicalPlan(), 1)).toEqual([]);
		expect(PlanCommands.toggleRainmaker(hidden, 1)).toEqual([]);
	});

	test.each([
		{
			why: "dies",
			command: (document: PlanDocument.PlanDocument) =>
				PlanCommands.setStatus(document, 2, "dead"),
		},
		{
			why: "jumps",
			command: (document: PlanDocument.PlanDocument) =>
				PlanCommands.setStatus(document, 2, "jumping"),
		},
		{
			why: "starts the special",
			command: (document: PlanDocument.PlanDocument) =>
				PlanCommands.toggleSpecial(document, 2),
		},
		{
			why: "is hidden",
			command: (document: PlanDocument.PlanDocument) =>
				PlanCommands.toggleHidden(document, 2),
		},
		{
			why: "is removed",
			command: (document: PlanDocument.PlanDocument) =>
				PlanCommands.emptySlot(document, 2),
		},
	])(
		"the carrier drops the Rainmaker where they stand when they $why",
		({ command }) => {
			const plan = rainmakerPlan({ carrier: 2 });
			const editor = PlanEditor.create(plan);

			editor.apply(command(editor.getDocument()));

			expect(editor.getDocument().objective).toMatchObject({
				rainmaker: { position: plan.slots[2]!.position },
			});
		},
	);

	test("the carrier keeps the Rainmaker while sharking or moving", () => {
		const editor = PlanEditor.create(rainmakerPlan({ carrier: 2 }));

		editor.apply(PlanCommands.setStatus(editor.getDocument(), 2, "sharking"));
		editor.apply(PlanCommands.placePlayer(editor.getDocument(), 2, [800, 500]));

		expect(carrierOf(editor.getDocument())).toBe(2);
	});
});

describe("PlanCommands.toggleBasket", () => {
	const openBasketOf = (document: PlanDocument.PlanDocument) =>
		document.objective.mode === "CB"
			? document.objective.openBasket
			: undefined;

	test("opens a team's basket, the other team's shutting it, and shuts it again", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 3, mode: "CB" }),
		);
		const baskets: unknown[] = [];
		for (const team of [0, 1, 1] as const) {
			editor.apply(PlanCommands.toggleBasket(editor.getDocument(), team));
			baskets.push(openBasketOf(editor.getDocument()));
		}

		expect(baskets).toEqual([0, 1, null]);
	});

	test("does nothing outside Clam Blitz", () => {
		expect(
			PlanCommands.toggleBasket(
				PlanDocument.empty({ stageId: 3, mode: "RM" }),
				0,
			),
		).toEqual([]);
	});
});

describe("PlanCommands.switchPhase", () => {
	test("goes through the stage's layouts and back to the standard one", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 7, mode: "SZ" }),
		);
		const variants: Array<PlanDocument.MapVariant | undefined> = [];
		for (let skip = 0; skip < 2; skip++) {
			editor.apply(PlanCommands.switchPhase(editor.getDocument()));
			variants.push(editor.getDocument().variant);
		}

		expect(variants).toEqual(["lowTide", undefined]);
	});

	test.each([
		{ mode: "SZ", expected: ["centreLeft", "centreRight", undefined] },
		{ mode: "TC", expected: [undefined, undefined, undefined] },
	] as const)(
		"goes through the layouts a stage has in $mode only",
		({ mode, expected }) => {
			const editor = PlanEditor.create(
				PlanDocument.empty({ stageId: 20, mode }),
			);
			const variants: Array<PlanDocument.MapVariant | undefined> = [];
			for (let skip = 0; skip < 3; skip++) {
				editor.apply(PlanCommands.switchPhase(editor.getDocument()));
				variants.push(editor.getDocument().variant);
			}

			expect(variants).toEqual(expected);
		},
	);

	test("goes through both later layouts of a stage with two", () => {
		const editor = PlanEditor.create(
			PlanDocument.empty({ stageId: 6, mode: "RM" }),
		);
		const variants: Array<PlanDocument.MapVariant | undefined> = [];
		for (let skip = 0; skip < 3; skip++) {
			editor.apply(PlanCommands.switchPhase(editor.getDocument()));
			variants.push(editor.getDocument().variant);
		}

		expect(variants).toEqual(["midTurn", "turned", undefined]);
	});

	test("keeps everything on the board", () => {
		const plan = PlanDocument.empty({ stageId: 11, mode: "TC" });
		plan.objective = {
			mode: "TC",
			clearedCheckpoints: ["0-0"],
			tower: 0.6,
			riders: [],
		};
		plan.ink = plan.ink.map(() => 1);
		const editor = PlanEditor.create(plan);

		editor.apply(PlanCommands.switchPhase(editor.getDocument()));

		expect(editor.getDocument()).toEqual({ ...plan, variant: "bridgesMoved" });
	});

	test("does nothing for a stage that doesn't change", () => {
		expect(
			PlanCommands.switchPhase(PlanDocument.empty({ stageId: 0, mode: "TW" })),
		).toEqual([]);
	});
});

describe("PlanCommands.setZoneOwner", () => {
	test("does nothing when the zone already has that owner", () => {
		const plan = PlanDocument.empty({ stageId: 3, mode: "SZ" });
		plan.objective = { mode: "SZ", zones: { "0": 1 } };

		expect(PlanCommands.setZoneOwner(plan, "0", 1)).toEqual([]);
		expect(PlanCommands.setZoneOwner(plan, "1", null)).toEqual([]);
	});
});

describe("PlanCommands on a map with a cutout", () => {
	const planOnCutout = () => {
		const editor = PlanEditor.create(typicalPlan());
		editor.apply(
			PlanCommands.switchMap(typicalPlan(), { stageId: CUTOUT_STAGE_ID }),
		);
		return editor.getDocument();
	};

	test("switching to it puts the tokens down the side edges of its modes' cutouts", () => {
		const document = planOnCutout();

		expect(
			document.slots.map((player) => player?.position?.[0] ?? null),
		).toEqual([360, 360, 360, 360, 1140, 1140, 1140, 1140]);
		for (const player of document.slots) {
			expect(player?.position?.[1]).toBeGreaterThanOrEqual(100);
			expect(player?.position?.[1]).toBeLessThanOrEqual(700);
		}
	});

	test("keeps a token dropped outside the cutouts on their edge", () => {
		const editor = PlanEditor.create(planOnCutout());

		editor.apply(
			PlanCommands.placePlayer(editor.getDocument(), 0, [100, 1000]),
		);

		expect(editor.getDocument().slots[0]?.position).toEqual([300, 700]);
	});

	test("a mode change with a smaller cutout keeps the tokens inside the map", () => {
		const editor = PlanEditor.create(planOnCutout());
		editor.apply(PlanCommands.switchMode(editor.getDocument(), "RM"));
		editor.apply(PlanCommands.placePlayer(editor.getDocument(), 0, [0, 400]));

		editor.apply(PlanCommands.switchMode(editor.getDocument(), "SZ"));

		const document = editor.getDocument();
		const bounds = PlanMap.boundsOfPlan(document);
		expect(document.slots[0]?.position?.[0]).toBeGreaterThanOrEqual(bounds.x);
	});
});
