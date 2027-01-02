import { beforeEach, describe, expect, test, vi } from "vitest";
import type * as NavShortcuts from "~/components/layout/NavShortcuts";
import * as ChatCustomImageFactory from "~/db/seed/factories/ChatCustomImageFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQGroupLikeFactory from "~/db/seed/factories/SQGroupLikeFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import { CUSTOM_IMAGE_LIMITS } from "~/features/chat/chat-constants";
import { uploadImmutableToS3 } from "~/features/img-upload/s3.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import {
	refreshSendouQInstance,
	SendouQ,
} from "~/features/sendouq/core/SendouQ.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as ThemePalette from "~/features/theme/core/ThemePalette";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { SUPPORTER_MIN_PATRON_TIER } from "~/modules/permissions/utils";
import { callMutationAnswer, withNoUser } from "~/utils/Test";
import { errorToastMessageOf } from "~/utils/toasts.server";
import * as mutations from "./settings-mutations";

vi.mock("~/features/img-upload/s3.server", () => ({
	uploadImmutableToS3: vi.fn(),
}));

const OLD_WEAPON_ID: MainWeaponId = 0;
const NEW_WEAPON_ID: MainWeaponId = 40;

const users = UserFactory.pool();

const actorId = () => users.id(1);

const updateWeaponPool = (weaponId: MainWeaponId) =>
	callMutationAnswer(
		() =>
			mutations.updateMatchProfile({
				mapModePreferences: { modes: [], pool: [] },
				weaponPool: [{ id: weaponId, isFavorite: false }],
				vc: "NO",
				languages: [],
			}),
		{ user: actorId() },
	);

const ownWeaponsInQueue = () =>
	SendouQ.findOwnGroup(actorId())
		?.members.find((member) => member.id === actorId())
		?.weapons?.map((weapon) => weapon.weaponSplId);

describe("updateQuickAccess", () => {
	const savedPreferences = async () =>
		(await UserRepository.findLeanById(actorId()))?.preferences;

	const updateQuickAccess = (
		keys: Parameters<typeof mutations.updateQuickAccess>[0],
	) =>
		callMutationAnswer(() => mutations.updateQuickAccess(keys), {
			user: actorId(),
		});

	beforeEach(async () => {
		await users.create(1);
	});

	test("saves the order, and no icons at all as its own choice", async () => {
		await updateQuickAccess(["org-3", "plans", "profile"]);
		const picked = await savedPreferences();
		await updateQuickAccess([]);

		expect(picked?.quickAccess).toEqual(["org-3", "plans", "profile"]);
		expect((await savedPreferences())?.quickAccess).toEqual([]);
	});

	test("resetting forgets the choice and keeps the other preferences", async () => {
		await callMutationAnswer(
			() => mutations.updateSpoilerFreeMode({ newValue: true }),
			{ user: actorId() },
		);
		await updateQuickAccess(["plans"]);

		await updateQuickAccess(null);

		expect(await savedPreferences()).toEqual({ spoilerFreeMode: true });
	});

	test.each([
		{ why: "an unknown key", keys: ["not-a-page"] },
		{ why: "a duplicate", keys: ["plans", "plans"] },
	])("refuses $why", async ({ keys }) => {
		const answer = await updateQuickAccess(keys as NavShortcuts.Key[]);

		expect(answer).toMatchObject({ status: 400 });
		expect((await savedPreferences())?.quickAccess).toBeUndefined();
	});
});

describe("updateCustomTheme", () => {
	const cardTheme = async () => {
		const { userCards } = await withNoUser(() =>
			UserCardRepository.findAllByUserIdsCached({ userIds: [actorId()] }),
		);

		return userCards[actorId()]?.customTheme;
	};

	const updateTheme = (theme: ThemePalette.ThemeInput | null) =>
		callMutationAnswer(() => mutations.updateCustomTheme(theme), {
			user: actorId(),
		});

	beforeEach(async () => {
		UserCardRepository.clearUserCardCache();
		await users.create(1, null, { patronTier: SUPPORTER_MIN_PATRON_TIER });
	});

	test("a saved theme shows on the user's card right away, and a reset one is gone from it", async () => {
		const before = await cardTheme();

		await updateTheme(ThemePalette.DEFAULT_THEME_INPUT);
		const saved = await cardTheme();
		await updateTheme(null);

		expect(before).toBeNull();
		expect(saved).toEqual(ThemePalette.build(ThemePalette.DEFAULT_THEME_INPUT));
		expect(await cardTheme()).toBeNull();
	});
});

describe("updateMatchProfile", () => {
	beforeEach(async () => {
		await users.create(1, null, {
			matchProfile: { weaponPool: [{ id: OLD_WEAPON_ID, isFavorite: false }] },
		});
	});

	test("a new weapon pool is shown to the queue right away", async () => {
		await SQGroupFactory.create({ memberUserIds: [actorId()] });
		await refreshSendouQInstance();

		await updateWeaponPool(NEW_WEAPON_ID);

		expect(ownWeaponsInQueue()).toEqual([NEW_WEAPON_ID]);
	});

	test("updates the weapon pool of a user who is not queueing", async () => {
		await updateWeaponPool(NEW_WEAPON_ID);

		const weaponPool = await MatchProfileRepository.findWeaponPoolByUserId(
			actorId(),
		);
		expect(weaponPool.map((weapon) => weapon.weaponSplId)).toEqual([
			NEW_WEAPON_ID,
		]);
	});
});

const enableNoScreen = () =>
	callMutationAnswer(() => mutations.enableNoScreen(), { user: actorId() });

const ownGroupNoScreenAsSeenBy = (viewerId: number) =>
	SendouQ.lookingGroups(viewerId)[0]?.noScreen;

describe("enableNoScreen", () => {
	beforeEach(async () => {
		await users.create(8);
	});

	test("enables the setting, leaving the old one it replaces alone", async () => {
		await enableNoScreen();

		const settings = await MatchProfileRepository.findSettingsByUserId(
			actorId(),
		);
		expect(settings.noScreenNew).toBe(1);
		expect(settings.noScreen).toBe(0);
	});

	test("the queue sees the group avoiding it right away", async () => {
		await SQGroupFactory.create({
			memberUserIds: [users.id(1), users.id(2), users.id(3), users.id(4)],
		});
		await SQGroupFactory.create({
			memberUserIds: [users.id(5), users.id(6), users.id(7), users.id(8)],
		});
		await refreshSendouQInstance();

		await enableNoScreen();

		expect(ownGroupNoScreenAsSeenBy(users.id(5))).toBe(true);
	});

	test("leaves pending challenges in place", async () => {
		const ownGroup = await SQGroupFactory.create({
			memberUserIds: [users.id(1), users.id(2), users.id(3), users.id(4)],
		});
		const otherGroup = await SQGroupFactory.create({
			memberUserIds: [users.id(5), users.id(6), users.id(7), users.id(8)],
		});
		await SQGroupLikeFactory.create({
			likerGroupId: otherGroup.id,
			targetGroupId: ownGroup.id,
			createdByUserId: users.id(5),
		});
		await refreshSendouQInstance();

		await enableNoScreen();

		const likes = await SQGroupRepository.findAllLikesByGroupId(ownGroup.id);
		expect(likes.received).toHaveLength(1);
	});
});

const GIF_BYTES = Uint8Array.from(
	[..."GIF89a"].map((char) => char.charCodeAt(0)).concat([1, 0, 1, 0]),
);
const PNG_BYTES = Uint8Array.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0,
]);
const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0]);

const dataUrl = (mimeType: string, bytes: Uint8Array) =>
	`data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;

const addSticker = (image = dataUrl("image/gif", GIF_BYTES)) =>
	callMutationAnswer(
		() => mutations.addChatSticker({ image, name: "Booyah" }),
		{ user: actorId() },
	);

const isErrorToast = (response: unknown) =>
	errorToastMessageOf(response) !== null;

describe("addChatSticker", () => {
	beforeEach(() => {
		vi.mocked(uploadImmutableToS3).mockClear();
	});

	test("stores a supporter's sticker as uploaded", async () => {
		await users.create(1, null, { patronTier: 2 });

		await addSticker();

		const [upload] = vi.mocked(uploadImmutableToS3).mock.calls[0];
		expect(upload.contentType).toBe("image/gif");
		expect(Uint8Array.from(upload.body)).toEqual(GIF_BYTES);

		const stickers = await ChatCustomImageRepository.findAllByUserId({
			userId: actorId(),
			kind: "STICKER",
		});
		expect(stickers).toEqual([
			expect.objectContaining({ name: "Booyah", fileName: upload.key }),
		]);
	});

	test("takes the format from the file's bytes, not its declared type", async () => {
		await users.create(1, null, { patronTier: 2 });

		await addSticker(dataUrl("image/jpeg", PNG_BYTES));

		const [upload] = vi.mocked(uploadImmutableToS3).mock.calls[0];
		expect(upload.contentType).toBe("image/png");
		expect(upload.key).toMatch(/\.png$/);
	});

	test("rejects a JPEG", async () => {
		await users.create(1, null, { patronTier: 2 });

		const response = await addSticker(dataUrl("image/png", JPEG_BYTES));

		expect(response).toEqual({
			fieldErrors: { image: "forms:errors.stickerFormat" },
		});
		expect(uploadImmutableToS3).not.toHaveBeenCalled();
	});

	test("is for supporters only", async () => {
		await users.create(1);

		const response = await addSticker();

		expect(isErrorToast(response)).toBe(true);
		expect(uploadImmutableToS3).not.toHaveBeenCalled();
		expect(
			await ChatCustomImageRepository.countByUserId({
				userId: actorId(),
				kind: "STICKER",
			}),
		).toBe(0);
	});

	test("rejects an upload past the limit, deleted stickers not counting", async () => {
		await users.create(1, null, { patronTier: 2 });
		for (let i = 0; i < CUSTOM_IMAGE_LIMITS.STICKER.maxCount; i++) {
			await ChatCustomImageFactory.create({ userId: actorId() });
		}

		expect(isErrorToast(await addSticker())).toBe(true);
		expect(uploadImmutableToS3).not.toHaveBeenCalled();

		const [oldest] = await ChatCustomImageRepository.findAllByUserId({
			userId: actorId(),
			kind: "STICKER",
		});
		await callMutationAnswer(() => mutations.deleteChatSticker(oldest.id), {
			user: actorId(),
		});

		expect(isErrorToast(await addSticker())).toBe(false);
		expect(
			await ChatCustomImageRepository.countByUserId({
				userId: actorId(),
				kind: "STICKER",
			}),
		).toBe(CUSTOM_IMAGE_LIMITS.STICKER.maxCount);
	});
});

describe("renameChatSticker & deleteChatSticker", () => {
	const ownerId = () => users.id(2);

	beforeEach(async () => {
		await users.create(2);
	});

	test("a lapsed supporter can still rename and delete their stickers", async () => {
		const sticker = await ChatCustomImageFactory.create({ userId: actorId() });

		await callMutationAnswer(
			() => mutations.renameChatSticker({ stickerId: sticker.id, name: "GG" }),
			{ user: actorId() },
		);
		expect(
			(
				await ChatCustomImageRepository.findAllByUserId({
					userId: actorId(),
					kind: "STICKER",
				})
			)[0].name,
		).toBe("GG");

		await callMutationAnswer(() => mutations.deleteChatSticker(sticker.id), {
			user: actorId(),
		});
		expect(
			await ChatCustomImageRepository.countByUserId({
				userId: actorId(),
				kind: "STICKER",
			}),
		).toBe(0);
	});

	test.each([
		{
			why: "rename",
			call: (stickerId: number) =>
				mutations.renameChatSticker({ stickerId, name: "GG" }),
		},
		{
			why: "delete",
			call: (stickerId: number) => mutations.deleteChatSticker(stickerId),
		},
	])("can't $why another user's sticker", async ({ call }) => {
		const sticker = await ChatCustomImageFactory.create({
			userId: ownerId(),
			name: "Original",
		});

		const response = await callMutationAnswer(() => call(sticker.id), {
			user: actorId(),
		});

		expect(isErrorToast(response)).toBe(true);
		expect(
			await ChatCustomImageRepository.findAllByUserId({
				userId: ownerId(),
				kind: "STICKER",
			}),
		).toEqual([expect.objectContaining({ name: "Original" })]);
	});
});

const addEmote = (name = "booyah", image = dataUrl("image/png", PNG_BYTES)) =>
	callMutationAnswer(() => mutations.addChatEmote({ image, name }), {
		user: actorId(),
	});

const ownEmotes = () =>
	ChatCustomImageRepository.findAllByUserId({
		userId: actorId(),
		kind: "EMOTE",
	});

describe("addChatEmote", () => {
	beforeEach(() => {
		vi.mocked(uploadImmutableToS3).mockClear();
	});

	test("stores a supporter's emote as uploaded, its name lowercased", async () => {
		await users.create(1, null, { patronTier: 2 });

		await addEmote("Booyah");

		const [upload] = vi.mocked(uploadImmutableToS3).mock.calls[0];
		expect(upload.contentType).toBe("image/png");
		expect(upload.key).toMatch(/^chat-emote-/);
		expect(await ownEmotes()).toEqual([
			expect.objectContaining({ name: "booyah", fileName: upload.key }),
		]);
		expect(
			await ChatCustomImageRepository.countByUserId({
				userId: actorId(),
				kind: "STICKER",
			}),
		).toBe(0);
	});

	test.each([
		{ why: "a space", name: "big smile" },
		{ why: "a colon", name: "booyah:" },
		{ why: "one character", name: "b" },
	])("rejects a name with $why", async ({ name }) => {
		await users.create(1, null, { patronTier: 2 });

		const response = await addEmote(name);

		expect(response).toHaveProperty("fieldErrors.name");
		expect(uploadImmutableToS3).not.toHaveBeenCalled();
	});

	test("rejects a name another of the user's emotes has, a deleted one's is free", async () => {
		await users.create(1, null, { patronTier: 2 });
		const deleted = await ChatCustomImageFactory.create(
			{ userId: actorId(), kind: "EMOTE", name: "gg" },
			{ isDeleted: true },
		);
		await ChatCustomImageFactory.create({
			userId: actorId(),
			kind: "EMOTE",
			name: "booyah",
		});

		expect(await addEmote("Booyah")).toEqual({
			fieldErrors: { name: "forms:errors.emoteNameTaken" },
		});
		expect(uploadImmutableToS3).not.toHaveBeenCalled();

		await addEmote("gg");
		expect((await ownEmotes()).map((emote) => emote.name)).toEqual([
			"booyah",
			"gg",
		]);
		expect((await ownEmotes()).map((emote) => emote.id)).not.toContain(
			deleted.id,
		);
	});

	test("lets the same name be another user's emote or the user's sticker", async () => {
		await users.create(2, null, { patronTier: 2 });
		await ChatCustomImageFactory.create({
			userId: users.id(2),
			kind: "EMOTE",
			name: "booyah",
		});
		await ChatCustomImageFactory.create({
			userId: actorId(),
			name: "booyah",
		});

		await addEmote("booyah");

		expect(await ownEmotes()).toHaveLength(1);
	});

	test("rejects a file over the emote size limit", async () => {
		await users.create(1, null, { patronTier: 2 });
		const tooLarge = new Uint8Array(CUSTOM_IMAGE_LIMITS.EMOTE.maxBytes + 1);
		tooLarge.set(PNG_BYTES);

		const response = await addEmote("booyah", dataUrl("image/png", tooLarge));

		expect(isErrorToast(response)).toBe(true);
		expect(uploadImmutableToS3).not.toHaveBeenCalled();
	});

	test("is for supporters only", async () => {
		await users.create(1);

		expect(isErrorToast(await addEmote())).toBe(true);
		expect(uploadImmutableToS3).not.toHaveBeenCalled();
	});

	test("rejects an upload past the limit", async () => {
		await users.create(1, null, { patronTier: 2 });
		for (let i = 0; i < CUSTOM_IMAGE_LIMITS.EMOTE.maxCount; i++) {
			await ChatCustomImageFactory.create({
				userId: actorId(),
				kind: "EMOTE",
				name: `emote_${i}`,
			});
		}

		expect(isErrorToast(await addEmote())).toBe(true);
		expect(uploadImmutableToS3).not.toHaveBeenCalled();
	});
});

describe("renameChatEmote & deleteChatEmote", () => {
	test("renames and deletes the user's emote", async () => {
		await users.create(1);
		const emote = await ChatCustomImageFactory.create({
			userId: actorId(),
			kind: "EMOTE",
			name: "booyah",
		});

		await callMutationAnswer(
			() => mutations.renameChatEmote({ emoteId: emote.id, name: "GG" }),
			{ user: actorId() },
		);
		expect((await ownEmotes())[0].name).toBe("gg");

		await callMutationAnswer(() => mutations.deleteChatEmote(emote.id), {
			user: actorId(),
		});
		expect(await ownEmotes()).toEqual([]);
	});

	test("keeps an emote's own name, rejects another emote's", async () => {
		await users.create(1);
		const emote = await ChatCustomImageFactory.create({
			userId: actorId(),
			kind: "EMOTE",
			name: "booyah",
		});
		await ChatCustomImageFactory.create({
			userId: actorId(),
			kind: "EMOTE",
			name: "gg",
		});

		const renameTo = (name: string) =>
			callMutationAnswer(
				() => mutations.renameChatEmote({ emoteId: emote.id, name }),
				{ user: actorId() },
			);

		expect(await renameTo("booyah")).not.toHaveProperty("fieldErrors");
		expect(await renameTo("gg")).toEqual({
			fieldErrors: { name: "forms:errors.emoteNameTaken" },
		});
	});

	test.each([
		{
			why: "rename",
			call: (emoteId: number) =>
				mutations.renameChatEmote({ emoteId, name: "gg" }),
		},
		{
			why: "delete",
			call: (emoteId: number) => mutations.deleteChatEmote(emoteId),
		},
	])("can't $why a sticker as an emote", async ({ call }) => {
		await users.create(1);
		const sticker = await ChatCustomImageFactory.create({
			userId: actorId(),
			name: "Original",
		});

		const response = await callMutationAnswer(() => call(sticker.id), {
			user: actorId(),
		});

		expect(isErrorToast(response)).toBe(true);
		expect(
			await ChatCustomImageRepository.findAllByUserId({
				userId: actorId(),
				kind: "STICKER",
			}),
		).toEqual([expect.objectContaining({ name: "Original" })]);
	});
});
