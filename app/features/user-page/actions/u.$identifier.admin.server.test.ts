import type { ActionFunctionArgs } from "react-router";
import { beforeEach, describe, expect, test } from "vitest";
import { STAFF_TEST_ID } from "~/db/seed/constants";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { invariant } from "~/utils/invariant";
import type { TestUser } from "~/utils/Test";
import { wrappedAction } from "~/utils/Test";
import * as UserRepository from "../UserRepository.server";
import { userPageMiddleware } from "../user-page-middleware.server";
import type {
	addModNoteSchema,
	adminTabActionSchema,
} from "../user-page-schemas";
import { action } from "./u.$identifier.admin.server";

const addModNoteAction = wrappedAction<typeof addModNoteSchema>({
	action: actionOnUserPage,
	isJsonSubmission: true,
});
const adminTabAction = wrappedAction<typeof adminTabActionSchema>({
	action: actionOnUserPage,
});

const FORBIDDEN = "Response thrown with status code: 403";
const UNAUTHORIZED = "Response thrown with status code: 401";

const NOTE_TEXT = "Second account of a banned player";

const users = UserFactory.pool();
const targetId = () => users.id(1);

const modLog = () =>
	db
		.selectFrom("ModActionLog")
		.select([
			"ModActionLog.type",
			"ModActionLog.actorUserId",
			"ModActionLog.targetUserId",
			"ModActionLog.metadata",
		])
		.orderBy("ModActionLog.id", "asc")
		.execute();

describe("action", () => {
	const addNote = (actor: TestUser | undefined) =>
		addModNoteAction(
			{ _action: "ADD_MOD_NOTE", value: NOTE_TEXT },
			{ user: actor, params: { identifier: String(targetId()) } },
		);

	const deleteNote = (actor: TestUser | undefined, noteId: number) =>
		adminTabAction(
			{ _action: "DELETE_MOD_NOTE", noteId },
			{ user: actor, params: { identifier: String(targetId()) } },
		);

	const notesNow = async () => {
		const modInfo = await UserRepository.findModInfoById(targetId());
		invariant(modInfo, "The user is gone");

		return modInfo.modNotes;
	};

	const noteTextsNow = async () => (await notesNow()).map((note) => note.text);

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await UserFactory.createRegular();
		await users.create(1);
		await UserFactory.createStaff();
	});

	test("staff add a mod note about the user", async () => {
		await addNote(STAFF_TEST_ID);

		expect(await noteTextsNow()).toEqual([NOTE_TEXT]);
		expect(await modLog()).toEqual([
			{
				type: "ADD_MOD_NOTE",
				actorUserId: STAFF_TEST_ID,
				targetUserId: targetId(),
				metadata: { text: NOTE_TEXT },
			},
		]);
	});

	test.each([
		{
			why: "a regular user",
			actor: () => "regular" as const,
			error: FORBIDDEN,
		},
		{ why: "the user the page is about", actor: targetId, error: FORBIDDEN },
		{
			why: "a logged-out visitor",
			actor: () => undefined,
			error: UNAUTHORIZED,
		},
	])("rejects $why adding a mod note", async ({ actor, error }) => {
		await expect(addNote(actor())).rejects.toThrow(error);

		expect(await noteTextsNow()).toEqual([]);
	});

	describe("deleting a mod note", () => {
		let noteId: number;

		beforeEach(async () => {
			await addNote(STAFF_TEST_ID);
			noteId = (await notesNow())[0].noteId;
		});

		test("staff delete a mod note they wrote", async () => {
			await deleteNote(STAFF_TEST_ID, noteId);

			expect(await noteTextsNow()).toEqual([]);
			expect((await modLog()).at(-1)).toEqual({
				type: "DELETE_MOD_NOTE",
				actorUserId: STAFF_TEST_ID,
				targetUserId: targetId(),
				metadata: { text: NOTE_TEXT },
			});
		});

		test.each([
			{
				why: "a regular user",
				actor: () => "regular" as const,
				error: FORBIDDEN,
			},
			{ why: "the user the page is about", actor: targetId, error: FORBIDDEN },
			{
				why: "another staff member than the one who wrote it",
				actor: () => "admin" as const,
				error: FORBIDDEN,
			},
			{
				why: "a logged-out visitor",
				actor: () => undefined,
				error: UNAUTHORIZED,
			},
		])("rejects $why", async ({ actor, error }) => {
			await expect(deleteNote(actor(), noteId)).rejects.toThrow(error);

			expect(await noteTextsNow()).toEqual([NOTE_TEXT]);
		});
	});
});

// the action reads the user the page is about from the context the /u/:identifier middleware sets up
async function actionOnUserPage(args: ActionFunctionArgs) {
	let result: unknown;
	await userPageMiddleware(args as any, async () => {
		result = await action(args);
		return new Response();
	});

	return result;
}
