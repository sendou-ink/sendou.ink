import { beforeEach, describe, expect, test, vi } from "vitest";
import * as ChatStickerFactory from "~/db/seed/factories/ChatStickerFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as SQGroupLikeFactory from "~/db/seed/factories/SQGroupLikeFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ChatStickerRepository from "~/features/chat/ChatStickerRepository.server";
import { CUSTOM_STICKER_MAX_COUNT } from "~/features/chat/chat-constants";
import { uploadImmutableToS3 } from "~/features/img-upload/s3.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import {
	refreshSendouQInstance,
	SendouQ,
} from "~/features/sendouq/core/SendouQ.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { wrappedAction } from "~/utils/Test";
import type { settingsActionSchema } from "../settings-schemas.server";
import { action } from "./settings.server";

vi.mock("~/features/img-upload/s3.server", () => ({
	uploadImmutableToS3: vi.fn(),
}));

const OLD_WEAPON_ID: MainWeaponId = 0;
const NEW_WEAPON_ID: MainWeaponId = 40;

const settingsAction = wrappedAction<typeof settingsActionSchema>({
	action,
	isJsonSubmission: true,
});

const users = UserFactory.pool();

const actorId = () => users.id(1);

const updateWeaponPool = (weaponId: MainWeaponId) =>
	settingsAction(
		{
			_action: "UPDATE_MATCH_PROFILE",
			mapModePreferences: { modes: [], pool: [] },
			weaponPool: [{ id: weaponId, isFavorite: false }],
			vc: "NO",
			languages: [],
		},
		{ user: actorId() },
	);

const ownWeaponsInQueue = () =>
	SendouQ.findOwnGroup(actorId())
		?.members.find((member) => member.id === actorId())
		?.weapons?.map((weapon) => weapon.weaponSplId);

describe("settings action: UPDATE_MATCH_PROFILE", () => {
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
	settingsAction({ _action: "ENABLE_NO_SCREEN" }, { user: actorId() });

const ownGroupNoScreenAsSeenBy = (viewerId: number) =>
	SendouQ.lookingGroups(viewerId)[0]?.noScreen;

describe("settings action: ENABLE_NO_SCREEN", () => {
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

const dataUrl = (mimeType: string, bytes: Uint8Array) =>
	`data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;

const addSticker = (image = dataUrl("image/gif", GIF_BYTES)) =>
	settingsAction(
		{ _action: "ADD_CHAT_STICKER", image, name: "Booyah" },
		{ user: actorId() },
	);

const isErrorToast = (response: unknown) =>
	response instanceof Response &&
	Boolean(response.headers.get("Location")?.includes("__error"));

describe("settings action: ADD_CHAT_STICKER", () => {
	beforeEach(() => {
		vi.mocked(uploadImmutableToS3).mockClear();
	});

	test("stores a supporter's sticker as uploaded", async () => {
		await users.create(1, null, { patronTier: 2 });

		await addSticker();

		const [upload] = vi.mocked(uploadImmutableToS3).mock.calls[0];
		expect(upload.contentType).toBe("image/gif");
		expect(Uint8Array.from(upload.body)).toEqual(GIF_BYTES);

		const stickers = await ChatStickerRepository.findAllByUserId(actorId());
		expect(stickers).toEqual([
			expect.objectContaining({ name: "Booyah", fileName: upload.key }),
		]);
	});

	test("takes the format from the file's bytes, not its declared type", async () => {
		await users.create(1, null, { patronTier: 2 });

		await addSticker(dataUrl("image/gif", PNG_BYTES));

		const [upload] = vi.mocked(uploadImmutableToS3).mock.calls[0];
		expect(upload.contentType).toBe("image/png");
		expect(upload.key).toMatch(/\.png$/);
	});

	test("rejects a JPEG", async () => {
		await users.create(1, null, { patronTier: 2 });

		const response = await addSticker(dataUrl("image/jpeg", PNG_BYTES));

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
		expect(await ChatStickerRepository.countByUserId(actorId())).toBe(0);
	});

	test("rejects an upload past the limit, deleted stickers not counting", async () => {
		await users.create(1, null, { patronTier: 2 });
		for (let i = 0; i < CUSTOM_STICKER_MAX_COUNT; i++) {
			await ChatStickerFactory.create({ userId: actorId() });
		}

		expect(isErrorToast(await addSticker())).toBe(true);
		expect(uploadImmutableToS3).not.toHaveBeenCalled();

		const [oldest] = await ChatStickerRepository.findAllByUserId(actorId());
		await settingsAction(
			{ _action: "DELETE_CHAT_STICKER", stickerId: oldest.id },
			{ user: actorId() },
		);

		expect(isErrorToast(await addSticker())).toBe(false);
		expect(await ChatStickerRepository.countByUserId(actorId())).toBe(
			CUSTOM_STICKER_MAX_COUNT,
		);
	});
});

describe("settings action: RENAME_CHAT_STICKER & DELETE_CHAT_STICKER", () => {
	const ownerId = () => users.id(2);

	beforeEach(async () => {
		await users.create(2);
	});

	test("a lapsed supporter can still rename and delete their stickers", async () => {
		const sticker = await ChatStickerFactory.create({ userId: actorId() });

		await settingsAction(
			{ _action: "RENAME_CHAT_STICKER", stickerId: sticker.id, name: "GG" },
			{ user: actorId() },
		);
		expect(
			(await ChatStickerRepository.findAllByUserId(actorId()))[0].name,
		).toBe("GG");

		await settingsAction(
			{ _action: "DELETE_CHAT_STICKER", stickerId: sticker.id },
			{ user: actorId() },
		);
		expect(await ChatStickerRepository.countByUserId(actorId())).toBe(0);
	});

	test.each([
		{ why: "rename", body: { _action: "RENAME_CHAT_STICKER", name: "GG" } },
		{ why: "delete", body: { _action: "DELETE_CHAT_STICKER" } },
	] as const)("can't $why another user's sticker", async ({ body }) => {
		const sticker = await ChatStickerFactory.create({
			userId: ownerId(),
			name: "Original",
		});

		const response = await settingsAction(
			{ ...body, stickerId: sticker.id },
			{ user: actorId() },
		);

		expect(isErrorToast(response)).toBe(true);
		expect(await ChatStickerRepository.findAllByUserId(ownerId())).toEqual([
			expect.objectContaining({ name: "Original" }),
		]);
	});
});
