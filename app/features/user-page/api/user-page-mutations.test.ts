import { beforeEach, describe, expect, test } from "vitest";
import { REGULAR_USER_TEST_ID, STAFF_TEST_ID } from "~/db/seed/constants";
import * as ImageFactory from "~/db/seed/factories/ImageFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import type { ImageFieldValue } from "~/form/image-field";
import { SUPPORTER_MIN_PATRON_TIER } from "~/modules/permissions/utils";
import { invariant } from "~/utils/invariant";
import {
	assertResponseErrored,
	callMutationAnswer,
	type TestUser,
	withNoUser,
} from "~/utils/Test";
import * as UserRepository from "../UserRepository.server";
import * as mutations from "./user-page-mutations";

const users = UserFactory.pool();
const targetId = () => users.id(1);

const NOTE_TEXT = "Second account of a banned player";
const TINY_PNG_DATA_URL =
	"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";

const DEFAULT_PROFILE_FIELDS = {
	commissionsOpen: false,
	commissionText: null,
	country: null,
	customAvatar: null,
	customName: null,
	customUrl: null,
	inGameName: null,
	pronouns: [null, null],
} satisfies Parameters<typeof mutations.editProfile>[0];

describe("editProfile", () => {
	beforeEach(async () => {
		await UserFactory.createRegular();
	});

	test("saves the profile and stays on the page", async () => {
		const answer = await callMutationAnswer(
			() => mutations.editProfile({ ...DEFAULT_PROFILE_FIELDS, country: "FI" }),
			{ user: "regular" },
		);

		expect(answer).toMatchObject({ toast: { variant: "success" } });
		expect(
			(await UserRepository.findEditableProfileById(REGULAR_USER_TEST_ID))
				?.country,
		).toBe("FI");
	});

	test("shows the new name on the user's card right away", async () => {
		UserCardRepository.clearUserCardCache();
		const cardName = async () => {
			const { userCards } = await withNoUser(() =>
				UserCardRepository.findAllByUserIdsCached({
					userIds: [REGULAR_USER_TEST_ID],
				}),
			);

			return userCards[REGULAR_USER_TEST_ID]?.username;
		};
		const nameBefore = await cardName();

		await callMutationAnswer(
			() =>
				mutations.editProfile({
					...DEFAULT_PROFILE_FIELDS,
					customName: "Renamed",
				}),
			{ user: "regular" },
		);

		expect(nameBefore).not.toBe("Renamed");
		expect(await cardName()).toBe("Renamed");
	});

	describe("custom avatar of a non-supporter", () => {
		let avatarImgId: number;

		beforeEach(async () => {
			avatarImgId = (
				await ImageFactory.create({ submitterUserId: REGULAR_USER_TEST_ID })
			).id;
			await UserFactory.updateProfile(REGULAR_USER_TEST_ID, {
				customAvatarImgId: avatarImgId,
			});
		});

		const saveWithAvatar = (customAvatar: ImageFieldValue) =>
			callMutationAnswer(
				() =>
					mutations.editProfile({ ...DEFAULT_PROFILE_FIELDS, customAvatar }),
				{ user: "regular" },
			);

		const currentAvatarImgId = async () =>
			(await UserRepository.findEditableProfileById(REGULAR_USER_TEST_ID))
				?.customAvatarImgId;

		const ownImageCount = async () =>
			(
				await db
					.selectFrom("UnvalidatedUserSubmittedImage")
					.select(({ fn }) => fn.countAll<number>().as("count"))
					.where("submitterUserId", "=", REGULAR_USER_TEST_ID)
					.executeTakeFirstOrThrow()
			).count;

		test("keeps the avatar when the profile is saved", async () => {
			await saveWithAvatar({
				type: "EXISTING",
				imgId: avatarImgId,
				url: "avatar.webp",
			});

			expect(await currentAvatarImgId()).toBe(avatarImgId);
		});

		test("removes the avatar", async () => {
			await saveWithAvatar(null);

			expect(await currentAvatarImgId()).toBeNull();
		});

		test("can't swap the avatar to another image", async () => {
			const otherImgId = (
				await ImageFactory.create({ submitterUserId: REGULAR_USER_TEST_ID })
			).id;

			const response = await saveWithAvatar({
				type: "EXISTING",
				imgId: otherImgId,
				url: "other.webp",
			});

			assertResponseErrored(response);
			expect(await currentAvatarImgId()).toBe(avatarImgId);
		});

		test("can't upload a new avatar", async () => {
			const imageCountBefore = await ownImageCount();

			const response = await saveWithAvatar({
				type: "NEW",
				dataUrl: TINY_PNG_DATA_URL,
			});

			assertResponseErrored(response);
			expect(await currentAvatarImgId()).toBe(avatarImgId);
			expect(await ownImageCount()).toBe(imageCountBefore);
		});
	});
});

describe("saveWidgets", () => {
	beforeEach(async () => {
		await UserFactory.createRegular();
	});

	const saveTrophySettings = (settings: {
		favoriteTrophyIds: number[];
		hiddenTrophyIds: number[];
	}) =>
		callMutationAnswer(
			() =>
				mutations.saveWidgets({
					widgets: [{ id: "trophies-owned", settings }],
				}),
			{ user: "regular" },
		);

	const storedTrophySettings = async () => {
		const widgets =
			await UserRepository.findStoredWidgetsByUserId(REGULAR_USER_TEST_ID);

		return widgets.find((widget) => widget.id === "trophies-owned")?.settings;
	};

	test("saves a supporter's favorites without the hidden ones", async () => {
		await UserFactory.grant(REGULAR_USER_TEST_ID, {
			patronTier: SUPPORTER_MIN_PATRON_TIER,
		});

		await saveTrophySettings({
			favoriteTrophyIds: [1, 2, 3],
			hiddenTrophyIds: [2],
		});

		expect(await storedTrophySettings()).toEqual({
			favoriteTrophyIds: [1, 3],
			hiddenTrophyIds: [2],
		});
	});

	test("drops a non-supporter's favorites but keeps their hidden trophies", async () => {
		await saveTrophySettings({
			favoriteTrophyIds: [1, 3],
			hiddenTrophyIds: [2],
		});

		expect(await storedTrophySettings()).toEqual({
			favoriteTrophyIds: [],
			hiddenTrophyIds: [2],
		});
	});

	test("answers a supporter-only widget of a non-supporter with a field error", async () => {
		const result = await callMutationAnswer(
			() => mutations.saveWidgets({ widgets: [{ id: "patron-since" }] }),
			{ user: "regular" },
		);

		expect(result).toMatchObject({
			fieldErrors: { widgets: expect.any(String) },
		});
	});
});

describe("saveWidgetSettings", () => {
	beforeEach(async () => {
		await UserFactory.createRegular();
	});

	const saveBio = (bio: string) =>
		callMutationAnswer(
			() => mutations.saveWidgetSettings({ id: "bio", settings: { bio } }),
			{ user: "regular" },
		);

	const storedWidgets = () =>
		UserRepository.findStoredWidgetsByUserId(REGULAR_USER_TEST_ID);

	test("changes only the given widget of the layout", async () => {
		await UserFactory.grant(REGULAR_USER_TEST_ID, {
			widgets: [
				{ id: "teams" },
				{ id: "bio", settings: { bio: "Old" } },
				{ id: "join-date" },
			],
		});

		await saveBio("New");

		expect(await storedWidgets()).toEqual([
			{ id: "teams" },
			{ id: "bio", settings: { bio: "New" } },
			{ id: "join-date" },
		]);
	});

	test("keeps the rest of the default layout of a user who never saved one", async () => {
		const widgetsBefore = await storedWidgets();

		await saveBio("New");

		expect(await storedWidgets()).toEqual(
			widgetsBefore.map((widget) =>
				widget.id === "bio" ? { id: "bio", settings: { bio: "New" } } : widget,
			),
		);
	});

	test("keeps the widgets hidden while the user is no supporter", async () => {
		await UserFactory.grant(REGULAR_USER_TEST_ID, {
			widgets: [
				{ id: "patron-since" },
				{ id: "bio", settings: { bio: "Old" } },
			],
		});

		await saveBio("New");
		await UserFactory.grant(REGULAR_USER_TEST_ID, {
			patronTier: SUPPORTER_MIN_PATRON_TIER,
		});

		expect((await storedWidgets()).map((widget) => widget.id)).toEqual([
			"patron-since",
			"bio",
		]);
	});

	test("refuses a widget not on the profile", async () => {
		await UserFactory.grant(REGULAR_USER_TEST_ID, {
			widgets: [{ id: "teams" }],
		});

		assertResponseErrored(await saveBio("New"));
		expect(await storedWidgets()).toEqual([{ id: "teams" }]);
	});

	test("drops a non-supporter's favorite trophies", async () => {
		await callMutationAnswer(
			() =>
				mutations.saveWidgetSettings({
					id: "trophies-owned",
					settings: { favoriteTrophyIds: [1], hiddenTrophyIds: [2] },
				}),
			{ user: "regular" },
		);

		expect(await storedWidgets()).toContainEqual({
			id: "trophies-owned",
			settings: { favoriteTrophyIds: [], hiddenTrophyIds: [2] },
		});
	});
});

describe("mod notes", () => {
	const addNote = (actor: TestUser | undefined) =>
		callMutationAnswer(
			() => mutations.addModNote({ userId: targetId(), value: NOTE_TEXT }),
			{ user: actor },
		);

	const deleteNote = (actor: TestUser | undefined, noteId: number) =>
		callMutationAnswer(() => mutations.deleteModNote(noteId), { user: actor });

	const notesNow = async () => {
		const modInfo = await UserRepository.findModInfoById(targetId());
		invariant(modInfo, "The user is gone");

		return modInfo.modNotes;
	};

	const noteTextsNow = async () => (await notesNow()).map((note) => note.text);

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
		{ why: "a regular user", actor: () => "regular" as const, status: 403 },
		{ why: "the user the page is about", actor: targetId, status: 403 },
		{ why: "a logged-out visitor", actor: () => undefined, status: 401 },
	])("rejects $why adding a mod note", async ({ actor, status }) => {
		const response = await addNote(actor());

		expect((response as Response).status).toBe(status);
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
			{ why: "a regular user", actor: () => "regular" as const, status: 403 },
			{ why: "the user the page is about", actor: targetId, status: 403 },
			{
				why: "another staff member than the one who wrote it",
				actor: () => "admin" as const,
				status: 403,
			},
			{ why: "a logged-out visitor", actor: () => undefined, status: 401 },
		])("rejects $why", async ({ actor, status }) => {
			const response = await deleteNote(actor(), noteId);

			expect((response as Response).status).toBe(status);
			expect(await noteTextsNow()).toEqual([NOTE_TEXT]);
		});
	});
});
