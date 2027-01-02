import { beforeEach, describe, expect, test } from "vitest";
import * as ChatCustomImageFactory from "~/db/seed/factories/ChatCustomImageFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import { withUserId } from "~/utils/Test";
import * as ChatCustomImageRepository from "./ChatCustomImageRepository.server";

const users = UserFactory.pool();

const ownerId = () => users.id(1);
const otherUserId = () => users.id(2);

beforeEach(async () => {
	await users.create(2);
});

const ownStickers = () =>
	ChatCustomImageRepository.findAllByUserId({
		userId: ownerId(),
		kind: "STICKER",
	});

describe("ChatCustomImageRepository.findAllByUserId", () => {
	test("returns the user's stickers oldest first, leaving out deleted ones and other users'", async () => {
		const first = await ChatCustomImageFactory.create({ userId: ownerId() });
		await ChatCustomImageFactory.create(
			{ userId: ownerId() },
			{ isDeleted: true },
		);
		const third = await ChatCustomImageFactory.create({ userId: ownerId() });
		await ChatCustomImageFactory.create({ userId: otherUserId() });

		const stickers = await ownStickers();

		expect(stickers.map((sticker) => sticker.id)).toEqual([first.id, third.id]);
	});

	test("keeps stickers and emotes apart", async () => {
		const sticker = await ChatCustomImageFactory.create({ userId: ownerId() });
		const emote = await ChatCustomImageFactory.create({
			userId: ownerId(),
			kind: "EMOTE",
			name: "booyah",
		});

		expect((await ownStickers()).map((image) => image.id)).toEqual([
			sticker.id,
		]);
		expect(
			(
				await ChatCustomImageRepository.findAllByUserId({
					userId: ownerId(),
					kind: "EMOTE",
				})
			).map((image) => image.id),
		).toEqual([emote.id]);
	});
});

describe("ChatCustomImageRepository.isEmoteNameTaken", () => {
	const isTaken = (name: string, exceptId?: number) =>
		ChatCustomImageRepository.isEmoteNameTaken({
			userId: ownerId(),
			name,
			exceptId,
		});

	test("is true for a name one of the user's emotes has, unless it is the one excepted", async () => {
		const emote = await ChatCustomImageFactory.create({
			userId: ownerId(),
			kind: "EMOTE",
			name: "booyah",
		});

		expect(await isTaken("booyah")).toBe(true);
		expect(await isTaken("booyah", emote.id)).toBe(false);
	});

	test.each([
		{
			why: "a deleted emote's name",
			kind: "EMOTE",
			isOwn: true,
			isDeleted: true,
		},
		{ why: "a sticker's name", kind: "STICKER", isOwn: true, isDeleted: false },
		{
			why: "another user's emote's name",
			kind: "EMOTE",
			isOwn: false,
			isDeleted: false,
		},
	] as const)("is false for $why", async ({ kind, isOwn, isDeleted }) => {
		await ChatCustomImageFactory.create(
			{ userId: isOwn ? ownerId() : otherUserId(), kind, name: "booyah" },
			{ isDeleted },
		);

		expect(await isTaken("booyah")).toBe(false);
	});
});

describe("ChatCustomImageRepository.countByUserId", () => {
	test("counts the user's stickers that aren't deleted", async () => {
		await ChatCustomImageFactory.create({ userId: ownerId() });
		await ChatCustomImageFactory.create(
			{ userId: ownerId() },
			{ isDeleted: true },
		);
		await ChatCustomImageFactory.create({ userId: otherUserId() });

		expect(
			await ChatCustomImageRepository.countByUserId({
				userId: ownerId(),
				kind: "STICKER",
			}),
		).toBe(1);
	});
});

describe("ChatCustomImageRepository.updateOwnName", () => {
	test("renames the actor's own sticker", async () => {
		const sticker = await ChatCustomImageFactory.create({ userId: ownerId() });

		const updated = await withUserId(ownerId(), () =>
			ChatCustomImageRepository.updateOwnName({
				id: sticker.id,
				kind: "STICKER",
				name: "GG",
			}),
		);

		expect(updated).toBe(true);
		const [renamed] = await ownStickers();
		expect(renamed.name).toBe("GG");
	});

	test("leaves another user's sticker alone", async () => {
		const sticker = await ChatCustomImageFactory.create({
			userId: ownerId(),
			name: "Original",
		});

		const updated = await withUserId(otherUserId(), () =>
			ChatCustomImageRepository.updateOwnName({
				id: sticker.id,
				kind: "STICKER",
				name: "GG",
			}),
		);

		expect(updated).toBe(false);
		const [unchanged] = await ownStickers();
		expect(unchanged.name).toBe("Original");
	});

	test("can't rename a deleted sticker", async () => {
		const sticker = await ChatCustomImageFactory.create(
			{ userId: ownerId() },
			{ isDeleted: true },
		);

		const updated = await withUserId(ownerId(), () =>
			ChatCustomImageRepository.updateOwnName({
				id: sticker.id,
				kind: "STICKER",
				name: "GG",
			}),
		);

		expect(updated).toBe(false);
	});
});

describe("ChatCustomImageRepository.deleteOwnById", () => {
	test("soft deletes the actor's own sticker", async () => {
		const sticker = await ChatCustomImageFactory.create({ userId: ownerId() });

		const deleted = await withUserId(ownerId(), () =>
			ChatCustomImageRepository.deleteOwnById({
				id: sticker.id,
				kind: "STICKER",
			}),
		);

		expect(deleted).toBe(true);
		expect(await ownStickers()).toEqual([]);
	});

	test("leaves another user's sticker alone", async () => {
		const sticker = await ChatCustomImageFactory.create({ userId: ownerId() });

		const deleted = await withUserId(otherUserId(), () =>
			ChatCustomImageRepository.deleteOwnById({
				id: sticker.id,
				kind: "STICKER",
			}),
		);

		expect(deleted).toBe(false);
		expect(
			await ChatCustomImageRepository.countByUserId({
				userId: ownerId(),
				kind: "STICKER",
			}),
		).toBe(1);
	});
});

describe("ChatCustomImageRepository.areSendableByActor", () => {
	beforeEach(async () => {
		await UserFactory.grant(ownerId(), { patronTier: 2 });
	});

	test("is false for a lapsed supporter's own sticker", async () => {
		await users.create(1);
		const sticker = await ChatCustomImageFactory.create({ userId: ownerId() });

		expect(
			await withUserId(ownerId(), () =>
				ChatCustomImageRepository.areSendableByActor({
					ids: [sticker.id],
					kind: "STICKER",
				}),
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
		const sticker = await ChatCustomImageFactory.create(
			{ userId: isOwn ? ownerId() : otherUserId() },
			{ isDeleted },
		);

		expect(
			await withUserId(ownerId(), () =>
				ChatCustomImageRepository.areSendableByActor({
					ids: [sticker.id],
					kind: "STICKER",
				}),
			),
		).toBe(expected);
	});
});

describe("ChatCustomImageRepository.areSendableByActor, several", () => {
	beforeEach(async () => {
		await UserFactory.grant(ownerId(), { patronTier: 2 });
	});

	const emote = (userId: number) =>
		ChatCustomImageFactory.create({ userId, kind: "EMOTE", name: "booyah" });

	const areSendable = (ids: number[]) =>
		withUserId(ownerId(), () =>
			ChatCustomImageRepository.areSendableByActor({ ids, kind: "EMOTE" }),
		);

	test("is true for no ids", async () => {
		expect(await areSendable([])).toBe(true);
	});

	test("is true for own emotes, one of them repeated", async () => {
		const first = await emote(ownerId());
		const second = await emote(ownerId());

		expect(await areSendable([first.id, second.id, first.id])).toBe(true);
	});

	test("is false when one of them is another user's", async () => {
		const own = await emote(ownerId());
		const others = await emote(otherUserId());

		expect(await areSendable([own.id, others.id])).toBe(false);
	});
});

describe("ChatCustomImageRepository.areSendableByActor, kinds", () => {
	test("is false for an own emote sent as a sticker", async () => {
		await UserFactory.grant(ownerId(), { patronTier: 2 });
		const emote = await ChatCustomImageFactory.create({
			userId: ownerId(),
			kind: "EMOTE",
			name: "booyah",
		});

		const isSendableAs = (kind: "STICKER" | "EMOTE") =>
			withUserId(ownerId(), () =>
				ChatCustomImageRepository.areSendableByActor({ ids: [emote.id], kind }),
			);

		expect(await isSendableAs("STICKER")).toBe(false);
		expect(await isSendableAs("EMOTE")).toBe(true);
	});
});

describe("ChatCustomImageRepository.withCustomImages", () => {
	test("doesn't resolve an emote's id in a sticker token", async () => {
		const emote = await ChatCustomImageFactory.create({
			userId: ownerId(),
			kind: "EMOTE",
			name: "booyah",
		});
		const messages = [{ contents: `<sticker-${emote.id}>` }];

		expect(await ChatCustomImageRepository.withCustomImages(messages)).toEqual(
			messages,
		);
	});

	test("resolves each message's custom sticker, a deleted one too, and leaves the rest as is", async () => {
		const sticker = await ChatCustomImageFactory.create(
			{ userId: ownerId(), name: "GG" },
			{ isDeleted: true },
		);
		const messages = [
			{ contents: `gg <sticker-${sticker.id}>` },
			{ contents: "<sticker-booyah>" },
			{ contents: null },
			{ contents: "<sticker-424242>" },
		];

		expect(await ChatCustomImageRepository.withCustomImages(messages)).toEqual([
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
		const sticker = await ChatCustomImageFactory.create(
			{ userId: ownerId() },
			{ isRemovedByModerator: true },
		);

		const [message] = await ChatCustomImageRepository.withCustomImages([
			{ contents: `<sticker-${sticker.id}>` },
		]);

		expect(message.customSticker).toEqual({ id: sticker.id, removed: true });
	});

	test("resolves each message's custom emotes, a deleted one too, leaving out unknown ids", async () => {
		const emote = await ChatCustomImageFactory.create(
			{ userId: ownerId(), kind: "EMOTE", name: "moon" },
			{ isDeleted: true },
		);
		const removed = await ChatCustomImageFactory.create(
			{ userId: ownerId(), kind: "EMOTE", name: "gone" },
			{ isRemovedByModerator: true },
		);
		const sticker = await ChatCustomImageFactory.create({ userId: ownerId() });

		const [message] = await ChatCustomImageRepository.withCustomImages([
			{
				contents: `<emote-${emote.id}> <emote-${removed.id}> <emote-424242> <emote-${sticker.id}> <emote-${emote.id}> <sticker-${sticker.id}>`,
			},
		]);

		expect(message.customEmotes).toEqual([
			{
				id: emote.id,
				name: "moon",
				fileName: expect.any(String),
				removed: false,
			},
			{ id: removed.id, removed: true },
		]);
		expect(message.customSticker).toMatchObject({ id: sticker.id });
	});
});

describe("ChatCustomImageRepository.removeByModerator", () => {
	const moderatorId = () => users.id(3);

	beforeEach(async () => {
		await users.create(3);
	});

	test("marks the sticker removed and deleted, logs it and returns its file name", async () => {
		const sticker = await ChatCustomImageFactory.create({ userId: ownerId() });

		const fileName = await withUserId(moderatorId(), () =>
			ChatCustomImageRepository.removeByModerator(sticker.id),
		);

		const removed = await ChatCustomImageRepository.findByIdWithOwner(
			sticker.id,
		);
		expect(fileName).toBe(removed?.fileName);
		expect(removed?.moderatorRemovedAt).toEqual(expect.any(Temporal.Instant));
		expect(removed?.deletedAt).toEqual(expect.any(Temporal.Instant));
		expect(
			await ChatCustomImageRepository.countByUserId({
				userId: ownerId(),
				kind: "STICKER",
			}),
		).toBe(0);
		const log = await db
			.selectFrom("ModActionLog")
			.select([
				"ModActionLog.actorUserId",
				"ModActionLog.targetUserId",
				"ModActionLog.type",
			])
			.executeTakeFirstOrThrow();
		expect(log).toEqual({
			actorUserId: moderatorId(),
			targetUserId: ownerId(),
			type: "REMOVE_CHAT_CUSTOM_IMAGE",
		});
	});

	test("keeps the owner's delete time on a sticker they had deleted", async () => {
		const sticker = await ChatCustomImageFactory.create(
			{ userId: ownerId() },
			{ isDeleted: true },
		);
		const before = await ChatCustomImageRepository.findByIdWithOwner(
			sticker.id,
		);

		await withUserId(moderatorId(), () =>
			ChatCustomImageRepository.removeByModerator(sticker.id),
		);

		const after = await ChatCustomImageRepository.findByIdWithOwner(sticker.id);
		expect(after?.deletedAt).toEqual(before?.deletedAt);
	});

	test("returns null for a sticker already removed or unknown", async () => {
		const sticker = await ChatCustomImageFactory.create(
			{ userId: ownerId() },
			{ isRemovedByModerator: true },
		);

		expect(
			await withUserId(moderatorId(), () =>
				ChatCustomImageRepository.removeByModerator(sticker.id),
			),
		).toBeNull();
		expect(
			await withUserId(moderatorId(), () =>
				ChatCustomImageRepository.removeByModerator(424242),
			),
		).toBeNull();
	});
});
