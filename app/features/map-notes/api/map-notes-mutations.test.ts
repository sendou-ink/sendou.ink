import { beforeEach, describe, expect, test } from "vitest";
import * as MapNoteFactory from "~/db/seed/factories/MapNoteFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import * as PlanEncoding from "~/features/map-planner/core/PlanEncoding";
import { planOf, typicalPlan } from "~/features/map-planner/tests/fixtures";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
	readQuery,
	withUserId,
} from "~/utils/Test";
import * as MapNote from "../core/MapNote";
import * as MapNoteRepository from "../MapNoteRepository.server";
import * as mutations from "./map-notes-mutations";
import * as queries from "./map-notes-queries";

const MAP = { stageId: 9, mode: "SZ" } as const;
const OTHER_MAP = { stageId: 3, mode: "TC" } as const;
const SAME_STAGE_OTHER_MODE = { stageId: 9, mode: "RM" } as const;

const notesOf = (stageId: number, user?: number) =>
	readQuery(() => queries.mapNotes(stageId as typeof MAP.stageId), { user });
const saveNote = (
	input: Parameters<typeof mutations.saveMapNote>[0],
	user?: number,
) => callMutationAnswer(() => mutations.saveMapNote(input), { user });

const PRIVATE = { type: "PRIVATE" } as const;

const users = UserFactory.pool();
const authorId = () => users.id(1);
const otherUserId = () => users.id(2);

const textsSeenBy = async (user?: number) =>
	(await notesOf(MAP.stageId, user)).flatMap((note) =>
		note.tabs.map((tab) => tab.text),
	);

describe("mapNotes", () => {
	beforeEach(async () => {
		await users.create(2);
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "push left" }],
		});
	});

	test.each([
		{ why: "the author", user: authorId, expected: ["push left"] },
		{ why: "another user", user: otherUserId, expected: [] },
		{
			why: "a visitor who isn't logged in",
			user: () => undefined,
			expected: [],
		},
	])("lists the notes of the stage to $why", async ({ user, expected }) => {
		expect(await textsSeenBy(user())).toEqual(expected);
	});

	test("lists the notes of the stage in another mode too", async () => {
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [
				{ board: PlanDocument.empty(SAME_STAGE_OTHER_MODE), text: "rainmaker" },
			],
		});

		expect(await textsSeenBy(authorId())).toEqual(["rainmaker", "push left"]);
	});

	test("lists nothing of another stage", async () => {
		expect(await notesOf(OTHER_MAP.stageId, authorId())).toEqual([]);
	});
});

describe("deleteMapNote", () => {
	beforeEach(async () => {
		await users.create(2);
		await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "push left" }],
		});
	});

	test("deletes a note only for its author", async () => {
		const { id: noteId } = await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "hold mid" }],
		});

		await callMutation(() => mutations.deleteMapNote(noteId), {
			user: otherUserId(),
		});
		expect(await textsSeenBy(authorId())).toHaveLength(2);

		await callMutation(() => mutations.deleteMapNote(noteId), {
			user: authorId(),
		});
		expect(await textsSeenBy(authorId())).toEqual(["push left"]);
	});
});

describe("saveMapNote", () => {
	const ownNotes = (map: typeof MAP | typeof OTHER_MAP) =>
		withUserId(authorId(), () =>
			MapNoteRepository.findAllVisibleByStageId(map.stageId),
		);

	beforeEach(async () => {
		await users.create(2);
	});

	test("saves the tabs as one note, each found by its stage with its text", async () => {
		const plan = planOf(typicalPlan(), PlanDocument.empty(OTHER_MAP));

		await saveNote(
			{
				tabs: MapNote.draftsOf(plan, { tab00001: "push left" }),
				visibility: PRIVATE,
			},
			authorId(),
		);

		const [note] = await ownNotes(MAP);
		const [sameNote] = await ownNotes(OTHER_MAP);
		expect(note.tabs).toMatchObject([
			{ text: "push left", weapons: [expect.any(Array), expect.any(Array)] },
		]);
		expect(sameNote.tabs).toMatchObject([{ text: null }]);
		expect(sameNote.id).toBe(note.id);
	});

	test.each([
		{ why: "isn't a plan", plan: "{}" },
		{
			why: "is a plan of more than one tab",
			plan: PlanEncoding.encode(
				planOf(typicalPlan(), PlanDocument.empty(OTHER_MAP)),
			),
		},
	])("saves nothing when a tab $why", async ({ plan }) => {
		const [readable] = MapNote.draftsOf(
			planOf(PlanDocument.empty(OTHER_MAP)),
			{},
		);

		const response = await saveNote(
			{ tabs: [readable, { plan, text: null }], visibility: PRIVATE },
			authorId(),
		);

		assertResponseErrored(response);
		expect(await ownNotes(OTHER_MAP)).toEqual([]);
	});

	test("turns away a visitor who isn't logged in", async () => {
		const response = await saveNote({
			tabs: MapNote.draftsOf(planOf(typicalPlan()), {}),
			visibility: PRIVATE,
		});

		expect(response).toMatchObject({ status: 401 });
	});

	describe("visibility", () => {
		const saveAs = (visibility: MapNote.Visibility) =>
			saveNote(
				{
					tabs: MapNote.draftsOf(planOf(PlanDocument.empty(MAP)), {}),
					visibility,
				},
				authorId(),
			);

		test("saves a note shared with a team the author is on", async () => {
			const team = await TeamFactory.create({ memberUserIds: [authorId()] });

			await saveAs({ type: "TEAM", teamId: team.id });

			const [note] = await ownNotes(MAP);
			expect(note).toMatchObject({ visibility: "TEAM", teamName: team.name });
		});

		test("saves nothing shared with a team the author isn't on", async () => {
			const team = await TeamFactory.create({
				memberUserIds: [otherUserId()],
			});

			const response = await saveAs({ type: "TEAM", teamId: team.id });

			assertResponseErrored(response);
			expect(await ownNotes(MAP)).toEqual([]);
		});

		test("turns away a public note of a user without the role", async () => {
			expect(await saveAs({ type: "PUBLIC" })).toMatchObject({ status: 403 });
			expect(await ownNotes(MAP)).toEqual([]);
		});

		test.each<{ why: string; grant: Parameters<typeof UserFactory.grant>[1] }>([
			{
				why: "the public map note adder role",
				grant: { roles: ["PUBLIC_MAP_NOTE_ADDER"] },
			},
			{ why: "a supporter's patronage", grant: { patronTier: 2 } },
		])("saves a public note of a user with $why", async ({ grant }) => {
			await UserFactory.grant(authorId(), grant);

			await saveAs({ type: "PUBLIC" });

			const [note] = await ownNotes(MAP);
			expect(note.visibility).toBe("PUBLIC");
		});
	});
});
