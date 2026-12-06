import { beforeEach, describe, expect, test } from "vitest";
import * as MapNoteFactory from "~/db/seed/factories/MapNoteFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as PlanDocument from "~/features/map-planner/core/PlanDocument";
import * as PlanEncoding from "~/features/map-planner/core/PlanEncoding";
import { planOf, typicalPlan } from "~/features/map-planner/tests/fixtures";
import {
	assertResponseErrored,
	withUserId,
	wrappedAction,
	wrappedLoader,
} from "~/utils/Test";
import * as MapNote from "../core/MapNote";
import * as MapNoteRepository from "../MapNoteRepository.server";
import type { mapNotesActionSchema } from "../map-notes-schemas";
import { MAP_NOTES_URL, mapNotesPath } from "../map-notes-urls";
import {
	action,
	loader,
	type MapNotesLoaderData,
	shouldRevalidate,
} from "./map-notes";

const MAP = { stageId: 9, mode: "SZ" } as const;
const OTHER_MAP = { stageId: 3, mode: "TC" } as const;
const SAME_STAGE_OTHER_MODE = { stageId: 9, mode: "RM" } as const;

const notesLoader = wrappedLoader<MapNotesLoaderData>({ loader });
const notesAction = wrappedAction<typeof mapNotesActionSchema>({ action });
/** The planner sends a note as JSON, its plans being too big for a form. */
const saveAction = wrappedAction<typeof mapNotesActionSchema>({
	action,
	isJsonSubmission: true,
});

const PRIVATE = { type: "PRIVATE" } as const;

const users = UserFactory.pool();
const authorId = () => users.id(1);
const otherUserId = () => users.id(2);

const textsSeenBy = async (user?: number) =>
	(await notesLoader({ user, url: mapNotesPath(MAP.stageId) })).notes.flatMap(
		(note) => note.tabs.map((tab) => tab.text),
	);

describe("map notes route", () => {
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
	])(
		"lists the notes of the stage in the URL to $why",
		async ({ user, expected }) => {
			expect(await textsSeenBy(user())).toEqual(expected);
		},
	);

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
		const { notes } = await notesLoader({
			user: authorId(),
			url: mapNotesPath(OTHER_MAP.stageId),
		});

		expect(notes).toEqual([]);
	});

	test("DELETE_NOTE deletes a note only for its author", async () => {
		const { id: noteId } = await MapNoteFactory.create({
			authorId: authorId(),
			tabs: [{ board: PlanDocument.empty(MAP), text: "hold mid" }],
		});

		await notesAction(
			{ _action: "DELETE_NOTE", noteId },
			{ user: otherUserId() },
		);
		expect(await textsSeenBy(authorId())).toHaveLength(2);

		await notesAction({ _action: "DELETE_NOTE", noteId }, { user: authorId() });
		expect(await textsSeenBy(authorId())).toEqual(["push left"]);
	});
});

describe("shouldRevalidate", () => {
	test.each([
		{
			why: "after a change to the notes",
			formAction: MAP_NOTES_URL,
			expected: true,
		},
		{
			why: "after another action of the page",
			formAction: "/to/1/matches/1",
			expected: false,
		},
		{
			why: "on a revalidation of the page",
			formAction: undefined,
			expected: false,
		},
	])("$why: $expected", ({ formAction, expected }) => {
		const url = new URL("https://sendou.ink/to/1/matches/1");

		expect(
			shouldRevalidate({
				currentUrl: url,
				currentParams: {},
				nextUrl: url,
				nextParams: {},
				formAction,
				defaultShouldRevalidate: true,
			}),
		).toBe(expected);
	});
});

describe("map notes route: SAVE_NOTE", () => {
	const ownNotes = (map: typeof MAP | typeof OTHER_MAP) =>
		withUserId(authorId(), () =>
			MapNoteRepository.findAllVisibleByStageId(map.stageId),
		);

	beforeEach(async () => {
		await users.create(2);
	});

	test("saves the tabs as one note, each found by its stage with its text", async () => {
		const plan = planOf(typicalPlan(), PlanDocument.empty(OTHER_MAP));

		await saveAction(
			{
				_action: "SAVE_NOTE",
				tabs: MapNote.draftsOf(plan, { tab00001: "push left" }),
				visibility: PRIVATE,
			},
			{ user: authorId() },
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

		const response = await saveAction(
			{
				_action: "SAVE_NOTE",
				tabs: [readable, { plan, text: null }],
				visibility: PRIVATE,
			},
			{ user: authorId() },
		);

		assertResponseErrored(response);
		expect(await ownNotes(OTHER_MAP)).toEqual([]);
	});

	test("turns away a visitor who isn't logged in", async () => {
		await expect(
			saveAction({
				_action: "SAVE_NOTE",
				tabs: MapNote.draftsOf(planOf(typicalPlan()), {}),
				visibility: PRIVATE,
			}),
		).rejects.toThrow("401");
	});

	describe("visibility", () => {
		const saveAs = (visibility: MapNote.Visibility) =>
			saveAction(
				{
					_action: "SAVE_NOTE",
					tabs: MapNote.draftsOf(planOf(PlanDocument.empty(MAP)), {}),
					visibility,
				},
				{ user: authorId() },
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
			await expect(saveAs({ type: "PUBLIC" })).rejects.toThrow("403");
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
