import { subHours } from "date-fns";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import * as ChatCustomImageFactory from "~/db/seed/factories/ChatCustomImageFactory";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as Bans from "~/features/ban/core/Bans.server";
import { chatRoomChannel, userChannel } from "~/features/events/events-types";
import {
	abortSubscriptions,
	flushEvents,
	subscribeTo,
} from "~/features/events/tests/fixtures";
import { clearSentNotificationsForTesting } from "~/features/notifications/core/notify.server";
import * as NotificationRepository from "~/features/notifications/NotificationRepository.server";
import { withUserId } from "~/utils/Test";
import * as ChatCustomImageRepository from "../ChatCustomImageRepository.server";
import * as ChatRepository from "../ChatRepository.server";
import * as Emotes from "../core/Emotes";
import * as Mentions from "../core/Mentions";
import * as Stickers from "../core/Stickers";
import { setupSqMatch } from "../tests/fixtures";
import { loader as roomsLoader } from "./api.chat.rooms";
import { loader as roomLoader } from "./api.chat.rooms.$id";
import { action as mentionsSeenAction } from "./api.chat.rooms.$id.mentions.seen";
import {
	loader as messagesLoader,
	action as sendAction,
} from "./api.chat.rooms.$id.messages";
import { action as readAction } from "./api.chat.rooms.$id.read";

const users = UserFactory.pool();

// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is site staff
const adminId = () => users.id(1);
const outsiderId = () => users.id(11);

beforeEach(async () => {
	await users.create(11);
	clearSentNotificationsForTesting();
});

afterEach(() => {
	abortSubscriptions();
});

describe("chat messages action", () => {
	test("inserts the message and returns it with the author resolved", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);

		const message = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "aaaaaaaaaa",
			contents: "hello",
		});

		expect(message.roomId).toBe(match.chatRoomId);
		expect(message.contents).toBe("hello");
		expect(message.authorUserId).toBe(alphaUserIds[0]);
		expect(message.author?.username).toEqual(expect.any(String));
	});

	test("publishes the message to participant user channels and the room channel", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		const bravoReceived = subscribeTo(userChannel(bravoUserIds[0]));
		const roomReceived = subscribeTo(chatRoomChannel(match.chatRoomId!));

		const message = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "bbbbbbbbbb",
			contents: "hello",
		});
		await flushEvents();

		expect(bravoReceived).toEqual([
			{ kind: "chatMessage", roomId: match.chatRoomId, message },
		]);
		expect(roomReceived).toEqual([
			{ kind: "chatMessage", roomId: match.chatRoomId, message },
		]);
	});

	test("retried send with the same publicId returns the existing message without publishing a duplicate row", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);

		const first = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "cccccccccc",
			contents: "hello",
		});
		const retried = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "cccccccccc",
			contents: "hello again",
		});

		expect(retried.id).toBe(first.id);
		expect(retried.contents).toBe("hello");

		const count = await db
			.selectFrom("ChatMessage")
			.select(({ fn }) => fn.countAll<number>().as("count"))
			.where("ChatMessage.roomId", "=", match.chatRoomId!)
			.executeTakeFirstOrThrow();
		expect(count.count).toBe(1);
	});

	test("400s empty contents", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);

		expect(
			await statusOf(
				sendMessage(alphaUserIds[0], match.chatRoomId!, {
					publicId: "dddddddddd",
					contents: "",
				}),
			),
		).toBe(400);
	});

	test.each([
		{ why: "at the limit is sent", textLength: 199, sent: true },
		{ why: "over the limit is refused", textLength: 200, sent: false },
	])(
		"a message with a mention counting as one character $why",
		async ({ textLength, sent }) => {
			const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);

			const status = await statusOf(
				sendMessage(alphaUserIds[0], match.chatRoomId!, {
					publicId: "mmmmmmmmmm",
					contents: `${"a".repeat(textLength)}${Mentions.token(bravoUserIds[0])}`,
				}),
			);

			expect(status).toBe(sent ? 200 : 400);
		},
	);

	test.each([
		{ room: "thread", textLength: 201, sent: true },
		{ room: "thread", textLength: 500, sent: true },
		{ room: "thread", textLength: 501, sent: false },
		{ room: "notes", textLength: 201, sent: true },
		{ room: "notes", textLength: 500, sent: true },
		{ room: "notes", textLength: 501, sent: false },
	] as const)(
		"a $textLength character message in a helpdesk $room room is sent: $sent",
		async ({ room, textLength, sent }) => {
			const requesterId = users.id(2);
			const post = await HelpdeskPostFactory.create(
				{ authorId: requesterId },
				{ notes: true },
			);

			const status = await statusOf(
				sendMessage(
					room === "thread" ? requesterId : adminId(),
					room === "thread" ? post.chatRoomId : post.internalChatRoomId!,
					{ publicId: "hhhhhhhhhh", contents: "a".repeat(textLength) },
				),
			);

			expect(status).toBe(sent ? 200 : 400);
		},
	);

	test.each([
		{
			why: "a sticker alone is sent",
			contents: "<sticker-booyah>",
			sent: true,
		},
		{
			why: "a full length text with a sticker is sent",
			contents: `${"a".repeat(200)} <sticker-booyah>`,
			sent: true,
		},
		{
			why: "two stickers are refused",
			contents: "<sticker-booyah> <sticker-sorry>",
			sent: false,
		},
		{
			why: "an unknown sticker is refused",
			contents: "<sticker-not-a-sticker>",
			sent: false,
		},
		{
			why: "a reply with text is sent",
			contents: `<reply-1> ${"a".repeat(200)}`,
			sent: true,
		},
		{
			why: "a reply with only a sticker is sent",
			contents: "<reply-1> <sticker-booyah>",
			sent: true,
		},
		{
			why: "a reply saying nothing is refused",
			contents: "<reply-1>",
			sent: false,
		},
		{
			why: "replying to two messages is refused",
			contents: "<reply-1> <reply-2> hi",
			sent: false,
		},
	])("$why", async ({ contents, sent }) => {
		const { match, alphaUserIds } = await setupSqMatch(users);

		const status = await statusOf(
			sendMessage(alphaUserIds[0], match.chatRoomId!, {
				publicId: "ssssssssss",
				contents,
			}),
		);

		expect(status).toBe(sent ? 200 : 400);
	});

	test("403s a non-participant", async () => {
		const { match } = await setupSqMatch(users);

		expect(
			await statusOf(
				sendMessage(outsiderId(), match.chatRoomId!, {
					publicId: "eeeeeeeeee",
					contents: "hello",
				}),
			),
		).toBe(403);
	});

	test("site staff observer can post into the match chat", async () => {
		const { match } = await setupSqMatch(users);

		const message = await sendMessageOk(adminId(), match.chatRoomId!, {
			publicId: "ssssssssss",
			contents: "staff here",
		});

		expect(message.authorUserId).toBe(adminId());
	});

	test("403s a participant once the room has expired", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await ChatRepository.updateRoomExpiresAt({
			roomId: match.chatRoomId!,
			expiresAt: subHours(new Date(), 1),
		});

		expect(
			await statusOf(
				sendMessage(alphaUserIds[0], match.chatRoomId!, {
					publicId: "ffffffffff",
					contents: "hello",
				}),
			),
		).toBe(403);
	});

	test("400s a publicId already claimed by another user's message", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "gggggggggg",
			contents: "hello",
		});

		expect(
			await statusOf(
				sendMessage(bravoUserIds[0], match.chatRoomId!, {
					publicId: "gggggggggg",
					contents: "not mine",
				}),
			),
		).toBe(400);
	});

	test("404s a room id with no owner", async () => {
		expect(
			await statusOf(
				sendMessage(outsiderId(), 424242, {
					publicId: "hhhhhhhhhh",
					contents: "hello",
				}),
			),
		).toBe(404);
	});
});

describe("chat messages action, custom stickers", () => {
	test("sends a supporter's own sticker, resolved in the returned message", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await UserFactory.grant(alphaUserIds[0], { patronTier: 2 });
		const sticker = await ChatCustomImageFactory.create({
			userId: alphaUserIds[0],
			name: "GG",
		});

		const message = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "ssssssssss",
			contents: `gg ${Stickers.token(sticker.id)}`,
		});

		expect(message.customSticker).toEqual({
			id: sticker.id,
			name: "GG",
			fileName: expect.any(String),
			removed: false,
		});
	});

	test.each([
		{ why: "another user's sticker", isOwn: false, isDeleted: false },
		{ why: "a sticker its owner deleted", isOwn: true, isDeleted: true },
	])("400s $why", async ({ isOwn, isDeleted }) => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		await UserFactory.grant(alphaUserIds[0], { patronTier: 2 });
		const sticker = await ChatCustomImageFactory.create(
			{ userId: isOwn ? alphaUserIds[0] : bravoUserIds[0] },
			{ isDeleted },
		);

		expect(
			await statusOf(
				sendMessage(alphaUserIds[0], match.chatRoomId!, {
					publicId: "tttttttttt",
					contents: Stickers.token(sticker.id),
				}),
			),
		).toBe(400);
	});

	test("400s an own sticker once its owner is no longer a supporter", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		const sticker = await ChatCustomImageFactory.create({
			userId: alphaUserIds[0],
		});

		expect(
			await statusOf(
				sendMessage(alphaUserIds[0], match.chatRoomId!, {
					publicId: "uuuuuuuuuu",
					contents: Stickers.token(sticker.id),
				}),
			),
		).toBe(400);
	});

	test("400s an unknown sticker id", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await UserFactory.grant(alphaUserIds[0], { patronTier: 2 });

		expect(
			await statusOf(
				sendMessage(alphaUserIds[0], match.chatRoomId!, {
					publicId: "vvvvvvvvvv",
					contents: Stickers.token(424242),
				}),
			),
		).toBe(400);
	});

	test("history keeps a sticker its owner deleted and hides one a moderator removed", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await UserFactory.grant(alphaUserIds[0], { patronTier: 2 });
		const deleted = await ChatCustomImageFactory.create({
			userId: alphaUserIds[0],
		});
		const removed = await ChatCustomImageFactory.create({
			userId: alphaUserIds[0],
		});
		for (const [i, sticker] of [deleted, removed].entries()) {
			await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
				publicId: `history${i}xx`,
				contents: Stickers.token(sticker.id),
			});
		}
		await withUserId(alphaUserIds[0], () =>
			ChatCustomImageRepository.deleteOwnById({
				id: deleted.id,
				kind: "STICKER",
			}),
		);
		await withUserId(alphaUserIds[0], () =>
			ChatCustomImageRepository.removeByModerator(removed.id),
		);

		const { messages } = await loadMessages(alphaUserIds[0], match.chatRoomId!);

		expect(messages.map((message) => message.customSticker)).toEqual([
			expect.objectContaining({ id: deleted.id, removed: false }),
			{ id: removed.id, removed: true },
		]);
	});
});

describe("chat messages action, custom emotes", () => {
	const emoteOf = (userId: number, name = "moon") =>
		ChatCustomImageFactory.create({ userId, kind: "EMOTE", name });

	test("sends a supporter's own emotes, resolved in the returned message", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await UserFactory.grant(alphaUserIds[0], { patronTier: 2 });
		const moon = await emoteOf(alphaUserIds[0], "moon");
		const star = await emoteOf(alphaUserIds[0], "star");

		const message = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "eeeeeeeee1",
			contents: `gg ${Emotes.customToken(moon.id)} ${Emotes.customToken(star.id)}`,
		});

		expect(message.customEmotes).toEqual([
			{
				id: moon.id,
				name: "moon",
				fileName: expect.any(String),
				removed: false,
			},
			{
				id: star.id,
				name: "star",
				fileName: expect.any(String),
				removed: false,
			},
		]);
	});

	test.each([
		{
			why: "another user's emote",
			isOwn: false,
			isDeleted: false,
			kind: "EMOTE",
		},
		{
			why: "an emote its owner deleted",
			isOwn: true,
			isDeleted: true,
			kind: "EMOTE",
		},
		{
			why: "an own sticker as an emote",
			isOwn: true,
			isDeleted: false,
			kind: "STICKER",
		},
	] as const)("400s $why", async ({ isOwn, isDeleted, kind }) => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		await UserFactory.grant(alphaUserIds[0], { patronTier: 2 });
		const own = await emoteOf(alphaUserIds[0]);
		const emote = await ChatCustomImageFactory.create(
			{ userId: isOwn ? alphaUserIds[0] : bravoUserIds[0], kind, name: "x" },
			{ isDeleted },
		);

		expect(
			await statusOf(
				sendMessage(alphaUserIds[0], match.chatRoomId!, {
					publicId: "eeeeeeeee2",
					contents: `${Emotes.customToken(own.id)} ${Emotes.customToken(emote.id)}`,
				}),
			),
		).toBe(400);
	});

	test("400s an own emote once its owner is no longer a supporter", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		const emote = await emoteOf(alphaUserIds[0]);

		expect(
			await statusOf(
				sendMessage(alphaUserIds[0], match.chatRoomId!, {
					publicId: "eeeeeeeee3",
					contents: Emotes.customToken(emote.id),
				}),
			),
		).toBe(400);
	});

	test("history keeps an emote its owner deleted and hides one a moderator removed", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await UserFactory.grant(alphaUserIds[0], { patronTier: 2 });
		const deleted = await emoteOf(alphaUserIds[0], "deleted");
		const removed = await emoteOf(alphaUserIds[0], "removed");
		await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "eeeeeeeee4",
			contents: `${Emotes.customToken(deleted.id)}${Emotes.customToken(removed.id)}`,
		});
		await withUserId(alphaUserIds[0], () =>
			ChatCustomImageRepository.deleteOwnById({
				id: deleted.id,
				kind: "EMOTE",
			}),
		);
		await withUserId(alphaUserIds[0], () =>
			ChatCustomImageRepository.removeByModerator(removed.id),
		);

		const { messages } = await loadMessages(alphaUserIds[0], match.chatRoomId!);

		expect(messages.at(-1)?.customEmotes).toEqual([
			expect.objectContaining({ id: deleted.id, removed: false }),
			{ id: removed.id, removed: true },
		]);
	});
});

describe("chat mention notifications", () => {
	test("notifies the mentioned users who can read the room, not the author or outsiders", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);

		await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "nnnnnnnnnn",
			contents: [bravoUserIds[0], outsiderId(), alphaUserIds[0]]
				.map(Mentions.token)
				.join(" "),
		});

		expect(await mentionNotifications(bravoUserIds[0])).toMatchObject([
			{
				seen: 0,
				meta: {
					roomId: match.chatRoomId,
					mentionerUsername: expect.any(String),
				},
			},
		]);
		expect(await mentionNotifications(outsiderId())).toHaveLength(0);
		expect(await mentionNotifications(alphaUserIds[0])).toHaveLength(0);
	});

	test("holds one unseen notification per room, reading the room resolving it", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		const mention = (publicId: string) =>
			sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
				publicId,
				contents: Mentions.token(bravoUserIds[0]),
			});

		await mention("oooooooooo");
		const second = await mention("pppppppppp");
		expect(await mentionNotifications(bravoUserIds[0])).toHaveLength(1);

		await markRead(bravoUserIds[0], match.chatRoomId!, second.id);
		expect(await mentionNotifications(bravoUserIds[0])).toMatchObject([
			{ seen: 1 },
		]);

		await mention("qqqqqqqqqq");
		expect(await mentionNotifications(bravoUserIds[0])).toMatchObject([
			{ seen: 0 },
			{ seen: 1 },
		]);
	});

	test("resolving the mentions of a room marks them seen without reading it", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "rrrrrrrrrr",
			contents: Mentions.token(bravoUserIds[0]),
		});

		await resolveMentions(bravoUserIds[0], match.chatRoomId!);

		expect(await mentionNotifications(bravoUserIds[0])).toMatchObject([
			{ seen: 1 },
		]);
		const data = await loadRooms(bravoUserIds[0]);
		expect(
			data.rooms.find((room) => room.id === match.chatRoomId)?.unreadCount,
		).toBe(1);
	});
});

describe("chat rooms loader", () => {
	test("returns the user's rooms with server-computed unread counts", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "iiiiiiiiii",
			contents: "hello",
		});

		const data = await loadRooms(bravoUserIds[0]);
		const matchRoom = data.rooms.find((room) => room.id === match.chatRoomId);

		expect(matchRoom).toMatchObject({
			type: "SQ_MATCH",
			unreadCount: 1,
			url: expect.stringContaining(String(match.id)),
		});
		expect(matchRoom?.participantUserIds).toHaveLength(8);
	});

	test("lists the room's participants by name for mentioning them", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);

		const data = await loadRooms(alphaUserIds[0]);
		const matchRoom = data.rooms.find((room) => room.id === match.chatRoomId);

		expect(
			matchRoom?.participants.map((user) => user.id).sort((a, b) => a - b),
		).toEqual([...alphaUserIds, ...bravoUserIds].sort((a, b) => a - b));
		expect(matchRoom?.participants[0].username).toEqual(expect.any(String));
	});

	test("exposes the room's inactive flag and latest message stats", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		const message = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "oooooooooo",
			contents: "hello",
		});
		await ChatRepository.updateRoomsInactive([match.chatRoomId], true);

		const data = await loadRooms(bravoUserIds[0]);
		const matchRoom = data.rooms.find((room) => room.id === match.chatRoomId);

		expect(matchRoom).toMatchObject({
			inactive: true,
			latestMessageId: message.id,
			latestMessageAt: message.createdAt,
		});
	});

	test("marks a participant's own room postable", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);

		const data = await loadRooms(alphaUserIds[0]);
		const matchRoom = data.rooms.find((room) => room.id === match.chatRoomId);

		expect(matchRoom?.canPost).toBe(true);
	});

	test("does not count the sender's own message as unread on their other devices", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "jjjjjjjjjj",
			contents: "hello",
		});

		const data = await loadRooms(alphaUserIds[0]);
		const matchRoom = data.rooms.find((room) => room.id === match.chatRoomId);

		expect(matchRoom?.unreadCount).toBe(0);
	});
});

describe("chat read action", () => {
	test("marking read clears the room's unread count", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		const message = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "kkkkkkkkkk",
			contents: "hello",
		});

		await markRead(bravoUserIds[0], match.chatRoomId!, message.id);

		const data = await loadRooms(bravoUserIds[0]);
		const matchRoom = data.rooms.find((room) => room.id === match.chatRoomId);
		expect(matchRoom?.unreadCount).toBe(0);
	});

	test("403s a non-participant", async () => {
		const { match } = await setupSqMatch(users);

		expect(await statusOf(markRead(outsiderId(), match.chatRoomId!, 1))).toBe(
			403,
		);
	});
});

describe("chat room messages loader", () => {
	test("returns the room's messages oldest first for a participant", async () => {
		const { match, alphaUserIds, bravoUserIds } = await setupSqMatch(users);
		await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "llllllllll",
			contents: "first",
		});
		await sendMessageOk(bravoUserIds[0], match.chatRoomId!, {
			publicId: "mmmmmmmmmm",
			contents: "second",
		});

		const data = await loadMessages(alphaUserIds[1], match.chatRoomId!);

		expect(data.messages.map((message) => message.contents)).toEqual([
			"first",
			"second",
		]);
		expect(data.messages[0].author?.username).toEqual(expect.any(String));
	});

	test("site staff observer can read the room", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "nnnnnnnnnn",
			contents: "hello",
		});

		const data = await loadMessages(adminId(), match.chatRoomId!);

		expect(data.messages).toHaveLength(1);
	});

	test("403s a non-participant", async () => {
		const { match } = await setupSqMatch(users);

		expect(await statusOf(loadMessages(outsiderId(), match.chatRoomId!))).toBe(
			403,
		);
	});

	test("404s an unknown room", async () => {
		expect(await statusOf(loadMessages(outsiderId(), 424242))).toBe(404);
	});
});

describe("chat room loader", () => {
	test("returns the room's info to a staff observer outside the room list", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		const message = await sendMessageOk(alphaUserIds[0], match.chatRoomId!, {
			publicId: "rrrrrrrrrr",
			contents: "hello",
		});

		const data = await loadRoom(adminId(), match.chatRoomId!);

		expect(data.room).toMatchObject({
			id: match.chatRoomId,
			type: "SQ_MATCH",
			latestMessageId: message.id,
		});
		expect(data.room.participantUserIds).toHaveLength(8);
	});

	test("403s a non-participant", async () => {
		const { match } = await setupSqMatch(users);

		expect(await statusOf(loadRoom(outsiderId(), match.chatRoomId!))).toBe(403);
	});

	test("a staff observer may post in the match room but only read a group room", async () => {
		const { match } = await setupSqMatch(users);
		const groupRoomId = await groupChatRoomId(match.alphaGroup.id);

		const matchRoom = await loadRoom(adminId(), match.chatRoomId!);
		const groupRoom = await loadRoom(adminId(), groupRoomId!);

		expect(matchRoom.room.canPost).toBe(true);
		expect(groupRoom.room.canPost).toBe(false);
	});

	test("participant loses the room once it is closed, site staff keeps it", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await ChatRepository.updateRoomExpiresAt({
			roomId: match.chatRoomId!,
			expiresAt: subHours(new Date(), 1),
		});
		await ChatRepository.closeExpiredRooms(new Date());

		expect(await statusOf(loadRoom(alphaUserIds[0], match.chatRoomId!))).toBe(
			403,
		);
		expect(await statusOf(loadRoom(adminId(), match.chatRoomId!))).toBe(200);
	});

	test("404s an unknown room", async () => {
		expect(await statusOf(loadRoom(adminId(), 424242))).toBe(404);
	});
});

describe("chat for a user banned from the site", () => {
	const ban = async (userId: number, { isHelpdeskRevoked = false } = {}) => {
		await UserFactory.grant(userId, {
			ban: { banned: 1, bannedReason: null, bannedByUserId: adminId() },
			isHelpdeskRevoked,
		});
		await Bans.refresh();
	};

	test("404s their rooms other than helpdesk threads", async () => {
		const { match, alphaUserIds } = await setupSqMatch(users);
		await ban(alphaUserIds[0]);

		expect(await statusOf(loadRoom(alphaUserIds[0], match.chatRoomId!))).toBe(
			404,
		);
		expect(
			await statusOf(loadMessages(alphaUserIds[0], match.chatRoomId!)),
		).toBe(404);
	});

	test("lists only their helpdesk threads", async () => {
		const { alphaUserIds } = await setupSqMatch(users);
		const post = await HelpdeskPostFactory.create({
			authorId: alphaUserIds[0],
		});
		await ban(alphaUserIds[0]);

		const data = await loadRooms(alphaUserIds[0]);

		expect(data.rooms.map((room) => room.id)).toEqual([post.chatRoomId]);
		expect(await statusOf(loadRoom(alphaUserIds[0], post.chatRoomId))).toBe(
			200,
		);
	});

	test("404s their tournament helpdesk threads and leaves them out of the list", async () => {
		const { alphaUserIds } = await setupSqMatch(users);
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: adminId(),
		});
		const post = await HelpdeskPostFactory.create({
			authorId: alphaUserIds[0],
			tournamentId,
		});
		await ban(alphaUserIds[0]);

		const data = await loadRooms(alphaUserIds[0]);

		expect(data.rooms).toEqual([]);
		expect(await statusOf(loadRoom(alphaUserIds[0], post.chatRoomId))).toBe(
			404,
		);
	});

	test("lists no rooms once their helpdesk access is revoked", async () => {
		const { alphaUserIds } = await setupSqMatch(users);
		await HelpdeskPostFactory.create({ authorId: alphaUserIds[0] });
		await ban(alphaUserIds[0], { isHelpdeskRevoked: true });

		const data = await loadRooms(alphaUserIds[0]);

		expect(data.rooms).toEqual([]);
	});
});

function groupChatRoomId(groupId: number) {
	return db
		.selectFrom("Group")
		.select("Group.chatRoomId")
		.where("Group.id", "=", groupId)
		.executeTakeFirstOrThrow()
		.then((group) => group.chatRoomId);
}

function sendMessage(
	userId: number,
	roomId: number,
	body: Record<string, unknown>,
) {
	const request = new Request(
		`http://app.com/api/chat/rooms/${roomId}/messages`,
		{
			method: "POST",
			body: JSON.stringify(body),
			headers: [["Content-Type", "application/json"]],
		},
	);

	return withUserId(userId, () =>
		sendAction({
			request,
			params: { id: String(roomId) },
			context: {} as any,
			pattern: "",
			url: new URL(request.url),
		} as ActionFunctionArgs),
	);
}

async function sendMessageOk(
	userId: number,
	roomId: number,
	body: Record<string, unknown>,
) {
	const result = await sendMessage(userId, roomId, body);
	if ("fieldErrors" in result) {
		throw new Error(`send failed: ${JSON.stringify(result.fieldErrors)}`);
	}

	return result.message;
}

function markRead(userId: number, roomId: number, lastSeenMessageId: number) {
	const request = new Request(`http://app.com/api/chat/rooms/${roomId}/read`, {
		method: "POST",
		body: JSON.stringify({ lastSeenMessageId }),
		headers: [["Content-Type", "application/json"]],
	});

	return withUserId(userId, () =>
		readAction({
			request,
			params: { id: String(roomId) },
			context: {} as any,
			pattern: "",
			url: new URL(request.url),
		} as ActionFunctionArgs),
	);
}

function resolveMentions(userId: number, roomId: number) {
	const request = new Request(
		`http://app.com/api/chat/rooms/${roomId}/mentions/seen`,
		{ method: "POST" },
	);

	return withUserId(userId, () =>
		mentionsSeenAction({
			request,
			params: { id: String(roomId) },
			context: {} as any,
			pattern: "",
			url: new URL(request.url),
		} as ActionFunctionArgs),
	);
}

async function mentionNotifications(userId: number) {
	const notifications = await NotificationRepository.findByUserId(userId);

	return notifications.filter(
		(notification) => notification.type === "CHAT_MENTION",
	);
}

function loadRooms(userId: number) {
	return withUserId(userId, () => roomsLoader());
}

function loadRoom(userId: number, roomId: number) {
	const request = new Request(`http://app.com/api/chat/rooms/${roomId}`);

	return withUserId(userId, () =>
		roomLoader({
			request,
			params: { id: String(roomId) },
			context: {} as any,
			pattern: "",
			url: new URL(request.url),
		} as LoaderFunctionArgs),
	);
}

function loadMessages(userId: number, roomId: number) {
	const request = new Request(
		`http://app.com/api/chat/rooms/${roomId}/messages`,
	);

	return withUserId(userId, () =>
		messagesLoader({
			request,
			params: { id: String(roomId) },
			context: {} as any,
			pattern: "",
			url: new URL(request.url),
		} as LoaderFunctionArgs),
	);
}

async function statusOf(promise: Promise<unknown>) {
	try {
		await promise;
		return 200;
	} catch (thrown) {
		if (thrown instanceof Response) return thrown.status;
		throw thrown;
	}
}
