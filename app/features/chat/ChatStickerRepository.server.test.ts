import { beforeEach, describe, expect, test } from "vitest";
import * as ChatStickerFactory from "~/db/seed/factories/ChatStickerFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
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
