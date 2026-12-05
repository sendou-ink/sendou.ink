import { beforeEach, describe, expect, test } from "vitest";
import * as ChatStickerFactory from "~/db/seed/factories/ChatStickerFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { withUserId } from "~/utils/Test";
import * as ChatStickerRepository from "./ChatStickerRepository.server";

const users = UserFactory.pool();

const ownerId = () => users.id(1);
const otherUserId = () => users.id(2);

beforeEach(async () => {
	await users.create(2);
});

describe("ChatStickerRepository.findAllByUserId", () => {
	test("returns the user's stickers oldest first, leaving out deleted ones and other users'", async () => {
		const first = await ChatStickerFactory.create({ userId: ownerId() });
		await ChatStickerFactory.create({ userId: ownerId() }, { isDeleted: true });
		const third = await ChatStickerFactory.create({ userId: ownerId() });
		await ChatStickerFactory.create({ userId: otherUserId() });

		const stickers = await ChatStickerRepository.findAllByUserId(ownerId());

		expect(stickers.map((sticker) => sticker.id)).toEqual([first.id, third.id]);
	});
});

describe("ChatStickerRepository.countByUserId", () => {
	test("counts the user's stickers that aren't deleted", async () => {
		await ChatStickerFactory.create({ userId: ownerId() });
		await ChatStickerFactory.create({ userId: ownerId() }, { isDeleted: true });
		await ChatStickerFactory.create({ userId: otherUserId() });

		expect(await ChatStickerRepository.countByUserId(ownerId())).toBe(1);
	});
});

describe("ChatStickerRepository.updateOwnName", () => {
	test("renames the actor's own sticker", async () => {
		const sticker = await ChatStickerFactory.create({ userId: ownerId() });

		const updated = await withUserId(ownerId(), () =>
			ChatStickerRepository.updateOwnName({ id: sticker.id, name: "GG" }),
		);

		expect(updated).toBe(true);
		const [renamed] = await ChatStickerRepository.findAllByUserId(ownerId());
		expect(renamed.name).toBe("GG");
	});

	test("leaves another user's sticker alone", async () => {
		const sticker = await ChatStickerFactory.create({
			userId: ownerId(),
			name: "Original",
		});

		const updated = await withUserId(otherUserId(), () =>
			ChatStickerRepository.updateOwnName({ id: sticker.id, name: "GG" }),
		);

		expect(updated).toBe(false);
		const [unchanged] = await ChatStickerRepository.findAllByUserId(ownerId());
		expect(unchanged.name).toBe("Original");
	});

	test("can't rename a deleted sticker", async () => {
		const sticker = await ChatStickerFactory.create(
			{ userId: ownerId() },
			{ isDeleted: true },
		);

		const updated = await withUserId(ownerId(), () =>
			ChatStickerRepository.updateOwnName({ id: sticker.id, name: "GG" }),
		);

		expect(updated).toBe(false);
	});
});

describe("ChatStickerRepository.deleteOwnById", () => {
	test("soft deletes the actor's own sticker", async () => {
		const sticker = await ChatStickerFactory.create({ userId: ownerId() });

		const deleted = await withUserId(ownerId(), () =>
			ChatStickerRepository.deleteOwnById(sticker.id),
		);

		expect(deleted).toBe(true);
		expect(await ChatStickerRepository.findAllByUserId(ownerId())).toEqual([]);
	});

	test("leaves another user's sticker alone", async () => {
		const sticker = await ChatStickerFactory.create({ userId: ownerId() });

		const deleted = await withUserId(otherUserId(), () =>
			ChatStickerRepository.deleteOwnById(sticker.id),
		);

		expect(deleted).toBe(false);
		expect(await ChatStickerRepository.countByUserId(ownerId())).toBe(1);
	});
});

describe("ChatStickerRepository.isSendableByActor", () => {
	beforeEach(async () => {
		await UserFactory.grant(ownerId(), { patronTier: 2 });
	});

	test("is false for a lapsed supporter's own sticker", async () => {
		await users.create(1);
		const sticker = await ChatStickerFactory.create({ userId: ownerId() });

		expect(
			await withUserId(ownerId(), () =>
				ChatStickerRepository.isSendableByActor(sticker.id),
			),
		).toBe(false);
	});

	test.each([
		{ why: "own sticker", isOwn: true, isDeleted: false, expected: true },
		{
			why: "deleted own sticker",
			isOwn: true,
			isDeleted: true,
			expected: false,
		},
		{
			why: "another user's sticker",
			isOwn: false,
			isDeleted: false,
			expected: false,
		},
	])("$why", async ({ isOwn, isDeleted, expected }) => {
		const sticker = await ChatStickerFactory.create(
			{ userId: isOwn ? ownerId() : otherUserId() },
			{ isDeleted },
		);

		expect(
			await withUserId(ownerId(), () =>
				ChatStickerRepository.isSendableByActor(sticker.id),
			),
		).toBe(expected);
	});
});

describe("ChatStickerRepository.withCustomStickers", () => {
	test("resolves each message's custom sticker, a deleted one too, and leaves the rest as is", async () => {
		const sticker = await ChatStickerFactory.create(
			{ userId: ownerId(), name: "GG" },
			{ isDeleted: true },
		);
		const messages = [
			{ contents: `gg <sticker-${sticker.id}>` },
			{ contents: "<sticker-booyah>" },
			{ contents: null },
			{ contents: "<sticker-424242>" },
		];

		expect(await ChatStickerRepository.withCustomStickers(messages)).toEqual([
			{
				...messages[0],
				customSticker: {
					id: sticker.id,
					name: "GG",
					fileName: expect.any(String),
					removed: false,
				},
			},
			messages[1],
			messages[2],
			messages[3],
		]);
	});

	test("gives a sticker a moderator removed without its name and file", async () => {
		const sticker = await ChatStickerFactory.create(
			{ userId: ownerId() },
			{ isRemovedByModerator: true },
		);

		const [message] = await ChatStickerRepository.withCustomStickers([
			{ contents: `<sticker-${sticker.id}>` },
		]);

		expect(message.customSticker).toEqual({ id: sticker.id, removed: true });
	});
});

describe("ChatStickerRepository.removeByModerator", () => {
	const moderatorId = () => users.id(3);

	beforeEach(async () => {
		await users.create(3);
	});

	test("marks the sticker removed and deleted, logs it and returns its file name", async () => {
		const sticker = await ChatStickerFactory.create({ userId: ownerId() });

		const fileName = await withUserId(moderatorId(), () =>
			ChatStickerRepository.removeByModerator(sticker.id),
		);

		const removed = await ChatStickerRepository.findByIdWithOwner(sticker.id);
		expect(fileName).toBe(removed?.fileName);
		expect(removed?.moderatorRemovedAt).toEqual(expect.any(Number));
		expect(removed?.deletedAt).toEqual(expect.any(Number));
		expect(await ChatStickerRepository.countByUserId(ownerId())).toBe(0);
		const log = await db
			.selectFrom("ModAuditLog")
			.select(["ModAuditLog.userId", "ModAuditLog.type"])
			.executeTakeFirstOrThrow();
		expect(log).toEqual({
			userId: moderatorId(),
			type: "CHAT_STICKER_REMOVED",
		});
	});

	test("keeps the owner's delete time on a sticker they had deleted", async () => {
		const sticker = await ChatStickerFactory.create(
			{ userId: ownerId() },
			{ isDeleted: true },
		);
		const before = await ChatStickerRepository.findByIdWithOwner(sticker.id);

		await withUserId(moderatorId(), () =>
			ChatStickerRepository.removeByModerator(sticker.id),
		);

		const after = await ChatStickerRepository.findByIdWithOwner(sticker.id);
		expect(after?.deletedAt).toBe(before?.deletedAt);
	});

	test("returns null for a sticker already removed or unknown", async () => {
		const sticker = await ChatStickerFactory.create(
			{ userId: ownerId() },
			{ isRemovedByModerator: true },
		);

		expect(
			await withUserId(moderatorId(), () =>
				ChatStickerRepository.removeByModerator(sticker.id),
			),
		).toBeNull();
		expect(
			await withUserId(moderatorId(), () =>
				ChatStickerRepository.removeByModerator(424242),
			),
		).toBeNull();
	});
});
