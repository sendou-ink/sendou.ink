import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import { faker } from "../core/faker";
import * as MapNoteFactory from "../factories/MapNoteFactory";
import type { SeededUsers } from "./users";

const TAB_NAMES = ["Opening", "Push", "Retake"];
const WEAPON_IDS: MainWeaponId[] = [40, 1010, 2070, 7010, 210, 310, 4020, 8000];
const PARAGRAPHS = [
	"Opening: three go mid together, the backline takes the perch and calls where they come from. No trades before the first paint is down.",
	"If they get the first pick we fall back to the plat and wait for specials, nobody goes in alone.",
	"Their snipe spot covers the whole right side. Paint the left wall early so the flank is open when we need it.",
	"Retake:\n- regroup at spawn drop\n- go right as three, one distracts left\n- specials together, never one at a time",
	"Holding the lead: one stays back at all times, the rest play around the objective and don't chase.",
	"Last 30 seconds: stop painting, everyone on the objective, save one special for overtime.",
	"Watch the drop behind mid, they use it every game after losing a fight there.",
	"Good weapons here: anything with range for the long lane, a bomb to clear the corner, one support special.",
];
const LONG_TEXT_PARAGRAPH_COUNT = 190;
/** One in this many of the notes without a drawing has a text near the longest ones written. */
const LONG_TEXT_EVERY = 4;

type MapArgs = { stageId: StageId; mode: ModeShort };

/**
 * The admin's notes: every ranked map gets a plan drawn in the planner (of three tabs or one) and
 * a note of text only, its board left empty, so the notes tab of any ranked match has both.
 */
export async function seedMapNotes(users: SeededUsers) {
	const maps = stageIds.flatMap((stageId) =>
		rankedModesShort.map((mode) => ({ stageId, mode })),
	);

	for (const [index, map] of maps.entries()) {
		await MapNoteFactory.create({
			authorId: users.adminId,
			tabs: drawnTabs(map, index % 2 === 0 ? TAB_NAMES.length : 1),
		});
		await MapNoteFactory.create({
			authorId: users.adminId,
			tabs: [
				{
					board: PlanDocument.empty(map),
					text: text(
						index % LONG_TEXT_EVERY === 0 ? LONG_TEXT_PARAGRAPH_COUNT : 3,
					),
				},
			],
		});
	}
}

function drawnTabs(map: MapArgs, count: number) {
	return TAB_NAMES.slice(0, count).map((name, step) => ({
		board: drawnBoard(map, step),
		name,
		text: text(2),
	}));
}

/** A board with both teams placed and a few drawings, everything further along the map with each `step`. */
function drawnBoard(map: MapArgs, step: number): PlanDocument.PlanDocument {
	const board = PlanDocument.empty(map);
	const advance = step * 90;

	board.slots = WEAPON_IDS.map((weaponId, slot) => ({
		...PlanDocument.newPlayer(weaponId),
		position: [
			slot < PlanDocument.SLOTS_PER_TEAM
				? 620 + advance + (slot % 2) * 70
				: 1260 + advance / 2 + (slot % 2) * 70,
			360 + (slot % PlanDocument.SLOTS_PER_TEAM) * 110,
		],
	}));
	board.drawings = [
		{
			id: PlanDocument.newId(),
			type: "arrow",
			color: "#ff4d4d",
			size: "M",
			from: [700 + advance, 520],
			to: [940 + advance, 440],
		},
		{
			id: PlanDocument.newId(),
			type: "stroke",
			color: "#ffffff",
			size: "S",
			points: [
				[720 + advance, 700],
				[800 + advance, 660],
				[900 + advance, 690],
				[980 + advance, 640],
			],
		},
		{
			id: PlanDocument.newId(),
			type: "text",
			color: "#ffffff",
			size: "M",
			position: [860, 300],
			text: TAB_NAMES[step].toLowerCase(),
		},
	];

	return board;
}

function text(paragraphCount: number) {
	return Array.from({ length: paragraphCount }, () =>
		faker.helpers.arrayElement(PARAGRAPHS),
	).join("\n\n");
}
