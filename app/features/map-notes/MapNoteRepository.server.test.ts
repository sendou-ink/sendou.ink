import { beforeEach, describe, expect, test } from "vitest";
import * as MapNoteFactory from "~/db/seed/factories/MapNoteFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import { planOf } from "~/features/map-planner/tests/fixtures";
import { LimitReachedError } from "~/utils/errors";
import { withNoUser, withUserId } from "~/utils/Test";
import * as MapNote from "./core/MapNote";
import * as MapNoteRepository from "./MapNoteRepository.server";
import { MAP_NOTE } from "./map-notes-constants";

const MAP = { stageId: 9, mode: "SZ" } as const;
const SAME_STAGE_OTHER_MODE = { stageId: 9, mode: "RM" } as const;
const OTHER_MAP = { stageId: 3, mode: "TC" } as const;

const users = UserFactory.pool();
const authorId = () => users.id(1);
const otherUserId = () => users.id(2);
const teammateId = () => users.id(3);

/** The texts of the tabs of each note the user sees on the map's stage. */
const ownTexts = (userId: number, map: typeof MAP | typeof OTHER_MAP = MAP) =>
	withUserId(userId, async () =>
		(await MapNoteRepository.findAllVisibleByStageId(map.stageId)).map((note) =>
			note.tabs.map((tab) => tab.text),
		),
	);

/** Saves a note of one empty tab of the map as the author would. */
const saveNote = () =>
	withUserId(authorId(), () =>
		MapNoteRepository.insertOwn(
			MapNote.draftsOf(planOf(PlanDocument.empty(MAP)), {}).map(
				(draft) => MapNote.contentOf(draft)!,
			),
			{ type: "PRIVATE" },
		),
	);

beforeEach(async () => {
	await users.create(3);
});

describe("findAllVisibleByStageId", () => {
	test("lists only the acting user's notes of the stage", async () => {
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "mine" }],
		});
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [
				{ board: PlanDocument.empty(OTHER_MAP), text: "mine, another map" },
			],
		});
		await MapNoteFactory.create({
			authorId: otherUserId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "theirs" }],
		});

		expect(await ownTexts(authorId())).toEqual([["mine"]]);
	});

	test.each([
		{ why: "a member of the team", viewer: teammateId, expected: [["team"]] },
		{ why: "a user not on the team", viewer: otherUserId, expected: [] },
	])(
		"lists a note shared with a team to $why",
		async ({ viewer, expected }) => {
			const team = await TeamFactory.create({
				memberUserIds: [authorId(), teammateId()],
			});
			await MapNoteFactory.create({
				authorId: authorId(),
				tabs: [{ board: PlanDocument.empty(MAP), text: "team" }],
				visibility: { type: "TEAM", teamId: team.id },
			});

			expect(await ownTexts(viewer())).toEqual(expected);
		},
	);

	test("leaves out others' public notes", async () => {
		await MapNoteFactory.create({
			authorId: otherUserId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "public" }],
			visibility: { type: "PUBLIC" },
		});

		expect(await ownTexts(authorId())).toEqual([]);
	});

	test("reads a note back with its author and who it is shared with", async () => {
		const team = await TeamFactory.create({
			name: "Alpha",
			memberUserIds: [authorId(), teammateId()],
		});
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP) }],
			visibility: { type: "TEAM", teamId: team.id },
		});

		const [note] = await withUserId(teammateId(), () =>
			MapNoteRepository.findAllVisibleByStageId(MAP.stageId),
		);

		expect(note).toMatchObject({
			author: { id: authorId() },
			visibility: "TEAM",
			teamName: "Alpha",
		});
	});

	test("lists the notes of the stage in every mode", async () => {
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "zones" }],
		});
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [
				{ board: PlanDocument.empty(SAME_STAGE_OTHER_MODE), text: "rainmaker" },
			],
		});

		expect(await ownTexts(authorId())).toEqual([["rainmaker"], ["zones"]]);
	});

	test("reads a tab back with its plan and what it is found by", async () => {
		const board = PlanDocument.empty(MAP);
		board.slots[0] = PlanDocument.newPlayer(40);
		board.slots[4] = PlanDocument.newPlayer(210);
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board, name: "Retake", text: "push left" }],
		});

		const [note] = await withUserId(authorId(), () =>
			MapNoteRepository.findAllVisibleByStageId(MAP.stageId),
		);

		expect(note.tabs).toMatchObject([
			{
				mode: "SZ",
				title: "Retake",
				text: "push left",
				weapons: [[40], [210]],
			},
		]);
		expect(MapNote.tabOf(note.tabs[0].plan)?.board).toEqual(board);
	});

	test("keeps the tabs of a note together in tab order", async () => {
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: ["tab 1", "tab 2", "tab 3"].map((text) => ({
				board: PlanDocument.empty(MAP),
				text,
			})),
		});

		expect(await ownTexts(authorId())).toEqual([["tab 1", "tab 2", "tab 3"]]);
	});

	test("leaves out a note's tabs of other stages", async () => {
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [
				{ board: PlanDocument.empty(MAP), text: "opening" },
				{ board: PlanDocument.empty(OTHER_MAP), text: "another map" },
				{ board: PlanDocument.empty(MAP), text: "retake" },
			],
		});

		expect(await ownTexts(authorId())).toEqual([["opening", "retake"]]);
		expect(await ownTexts(authorId(), OTHER_MAP)).toEqual([["another map"]]);
	});

	test("lists the note saved last first", async () => {
		const firstId = await saveNote();
		const secondId = await saveNote();

		const notes = await withUserId(authorId(), () =>
			MapNoteRepository.findAllVisibleByStageId(MAP.stageId),
		);

		expect(notes.map((note) => note.id)).toEqual([secondId, firstId]);
	});
});

describe("existsVisibleByStageId", () => {
	beforeEach(async () => {
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [
				{ board: PlanDocument.empty(OTHER_MAP) },
				{ board: PlanDocument.empty(MAP) },
			],
		});
	});

	test.each([
		{
			why: "the author on the stage of a tab",
			stageId: MAP.stageId,
			expected: true,
		},
		{ why: "the author on a stage of no tab", stageId: 5, expected: false },
	] as const)("$why", async ({ stageId, expected }) => {
		expect(
			await withUserId(authorId(), () =>
				MapNoteRepository.existsVisibleByStageId(stageId),
			),
		).toBe(expected);
	});

	test("a member of the team the note is shared with has one", async () => {
		const team = await TeamFactory.create({
			memberUserIds: [otherUserId(), teammateId()],
		});
		await MapNoteFactory.create({
			authorId: otherUserId(),
			tabs: [{ board: PlanDocument.empty(MAP) }],
			visibility: { type: "TEAM", teamId: team.id },
		});

		expect(
			await withUserId(teammateId(), () =>
				MapNoteRepository.existsVisibleByStageId(MAP.stageId),
			),
		).toBe(true);
	});

	test("another user has none", async () => {
		expect(
			await withUserId(otherUserId(), () =>
				MapNoteRepository.existsVisibleByStageId(MAP.stageId),
			),
		).toBe(false);
	});

	test("an anonymous viewer has none", async () => {
		expect(
			await withNoUser(() =>
				MapNoteRepository.existsVisibleByStageId(MAP.stageId),
			),
		).toBe(false);
	});
});

describe("findVisibleStageIds", () => {
	beforeEach(async () => {
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [
				{ board: PlanDocument.empty(OTHER_MAP) },
				{ board: PlanDocument.empty(MAP) },
			],
		});
	});

	test("lists the asked stages the author has a tab on, once each", async () => {
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP) }],
		});

		const stageIds = await withUserId(authorId(), () =>
			MapNoteRepository.findVisibleStageIds([MAP.stageId, 5]),
		);

		expect(stageIds).toEqual([MAP.stageId]);
	});

	test("another user sees none", async () => {
		expect(
			await withUserId(otherUserId(), () =>
				MapNoteRepository.findVisibleStageIds([MAP.stageId]),
			),
		).toEqual([]);
	});

	test("an anonymous viewer sees none", async () => {
		expect(
			await withNoUser(() =>
				MapNoteRepository.findVisibleStageIds([MAP.stageId]),
			),
		).toEqual([]);
	});
});

describe("insertOwn", () => {
	test("saves nothing when the note would take the user past the limit", async () => {
		const firstId = await saveNote();
		for (let saved = 1; saved < MAP_NOTE.MAX_PER_USER; saved++) {
			await saveNote();
		}

		await expect(saveNote()).rejects.toThrow(LimitReachedError);

		await withUserId(authorId(), () =>
			MapNoteRepository.deleteOwnById(firstId),
		);
		await expect(saveNote()).resolves.toEqual(expect.any(Number));
		await expect(saveNote()).rejects.toThrow(LimitReachedError);
	});
});

describe("deleteOwnById", () => {
	test("deletes the acting user's note with its tabs", async () => {
		const { id } = await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [
				{ board: PlanDocument.empty(MAP) },
				{ board: PlanDocument.empty(MAP) },
			],
		});

		await withUserId(authorId(), () => MapNoteRepository.deleteOwnById(id));

		expect(await ownTexts(authorId())).toEqual([]);
	});

	test("leaves another user's note alone", async () => {
		const { id } = await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "mine" }],
		});

		await withUserId(otherUserId(), () => MapNoteRepository.deleteOwnById(id));

		expect(await ownTexts(authorId())).toEqual([["mine"]]);
	});
});
