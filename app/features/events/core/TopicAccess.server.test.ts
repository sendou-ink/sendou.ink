import { beforeEach, describe, expect, test } from "vitest";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as Bans from "~/features/ban/core/Bans.server";
import * as TopicAccess from "./TopicAccess.server";

const users = UserFactory.pool();

// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is site staff
const adminId = () => users.id(1);
const memberId = () => users.id(2);
const outsiderId = () => users.id(4);

describe("TopicAccess.canSubscribeToAll", () => {
	test.each([
		{ topic: "sq-looking", allowed: true },
		{ topic: "scrims", allowed: true },
		{ topic: "lobbies", allowed: true },
		{ topic: "tournament__5", allowed: true },
		{ topic: "match__123", allowed: true },
		{ topic: "sq-group__7", allowed: true },
		{ topic: "lobby__3", allowed: true },
		{ topic: "user__5", allowed: false },
		{ topic: "chat-room__abc", allowed: false },
		{ topic: "chat-room__999", allowed: false },
		{ topic: "unknown-topic", allowed: false },
	])("$topic -> $allowed", async ({ topic, allowed }) => {
		expect(await TopicAccess.canSubscribeToAll(1, [topic])).toBe(allowed);
	});

	test.each([
		{ why: "the admin", userId: 1, allowed: true },
		{ why: "a user who isn't site staff", userId: 99_999, allowed: false },
	])(
		"the helpdesk inbox is for site staff: $why",
		async ({ userId, allowed }) => {
			expect(
				await TopicAccess.canSubscribeToAll(userId, ["helpdesk-inbox"]),
			).toBe(allowed);
		},
	);

	describe("chat room topics", () => {
		beforeEach(async () => {
			await users.create(4);
		});

		const setupGroupRoom = async () => {
			const group = await SQGroupFactory.create({
				memberUserIds: [memberId(), users.id(3)],
			});
			const { chatRoomId } = await db
				.selectFrom("Group")
				.select("Group.chatRoomId")
				.where("Group.id", "=", group.id)
				.executeTakeFirstOrThrow();

			return `chat-room__${chatRoomId}`;
		};

		test("participants may subscribe to their room", async () => {
			const topic = await setupGroupRoom();

			expect(await TopicAccess.canSubscribeToAll(memberId(), [topic])).toBe(
				true,
			);
		});

		test("site staff may subscribe as observers", async () => {
			const topic = await setupGroupRoom();

			expect(await TopicAccess.canSubscribeToAll(adminId(), [topic])).toBe(
				true,
			);
		});

		test("other users may not subscribe", async () => {
			const topic = await setupGroupRoom();

			expect(await TopicAccess.canSubscribeToAll(outsiderId(), [topic])).toBe(
				false,
			);
		});

		describe("for a user banned from the site", () => {
			const ban = async ({ isHelpdeskRevoked = false } = {}) => {
				await UserFactory.grant(memberId(), {
					ban: {
						bannedUntil: null,
						bannedReason: null,
						bannedByUserId: adminId(),
					},
					isHelpdeskRevoked,
				});
				await Bans.refresh();
			};
			const helpdeskTopic = async () => {
				const post = await HelpdeskPostFactory.create({
					authorId: memberId(),
				});

				return `chat-room__${post.chatRoomId}`;
			};

			test("may not subscribe to their other rooms", async () => {
				const topic = await setupGroupRoom();
				await ban();

				expect(await TopicAccess.canSubscribeToAll(memberId(), [topic])).toBe(
					false,
				);
			});

			test("may subscribe to their helpdesk thread", async () => {
				const topic = await helpdeskTopic();
				await ban();

				expect(await TopicAccess.canSubscribeToAll(memberId(), [topic])).toBe(
					true,
				);
			});

			test("may not subscribe to their helpdesk thread once the access is revoked", async () => {
				const topic = await helpdeskTopic();
				await ban({ isHelpdeskRevoked: true });

				expect(await TopicAccess.canSubscribeToAll(memberId(), [topic])).toBe(
					false,
				);
			});
		});

		test("one forbidden topic denies the whole batch", async () => {
			const topic = await setupGroupRoom();

			expect(
				await TopicAccess.canSubscribeToAll(memberId(), [
					topic,
					"tournament__5",
					"chat-room__999",
				]),
			).toBe(false);
		});
	});
});
