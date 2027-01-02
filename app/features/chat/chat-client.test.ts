import { describe, expect, test, vi } from "vitest";
import type { ServerEvent } from "~/features/events/events-types";
import { databaseTimestampToInstant } from "~/utils/dates";
import {
	type ChatClient,
	createChatClient,
	snapshotFromQueryData,
} from "./chat-client";
import type {
	ChatMessageAuthor,
	ChatMessageWithAuthor,
	ChatRoomListItem,
	RouteChatRoom,
} from "./chat-types";

const LONG_AGO = databaseTimestampToInstant(1);

const READ_DEBOUNCE_MS = 20;

const author = (id: number): ChatMessageAuthor => ({
	id,
	username: `user-${id}`,
	avatar: null,
	customUrl: null,
	pronouns: null,
	chatNameHue: null,
});

function room(overrides: Partial<ChatRoomListItem> = {}): ChatRoomListItem {
	return {
		id: 1,
		type: "SQ_MATCH",
		titleParams: { matchId: "17" },
		url: "/q/match/17",
		imageUrl: null,
		participantUserIds: [1, 2],
		participants: [],
		noteSentimentByUserId: {},
		labelByUserId: {},
		expiresAt: databaseTimestampToInstant(2_000_000_000),
		inactive: false,
		canPost: true,
		unreadCount: 0,
		latestMessageId: null,
		latestMessageAt: null,
		voiceJoinable: false,
		...overrides,
	};
}

function message(
	overrides: Partial<ChatMessageWithAuthor> = {},
): ChatMessageWithAuthor {
	const authorUserId = overrides.authorUserId ?? 2;
	return {
		id: 1,
		roomId: 1,
		authorUserId,
		type: null,
		contents: "hello",
		publicId: `public-${overrides.id ?? 1}`,
		createdAt: databaseTimestampToInstant(1_700_000_000),
		author: authorUserId === null ? null : author(authorUserId),
		...overrides,
	};
}

function routeRoom(
	listItem: ChatRoomListItem,
	messages: ChatMessageWithAuthor[] | null = null,
): RouteChatRoom {
	return { autoOpen: true, room: listItem, messages };
}

function createHarness({
	rooms = [room()],
	messages = [] as ChatMessageWithAuthor[],
	observedRoom = null as ChatRoomListItem | null,
	// in-flight forever by default; tests exercising the response path override it
	postMessage = vi.fn(
		() => new Promise<{ message: ChatMessageWithAuthor } | null>(() => {}),
	),
} = {}) {
	let eventListener: ((event: ServerEvent) => void) | null = null;

	const fetchRooms = vi.fn(async () => ({ rooms }));
	const fetchRoom = vi.fn(async (roomId: number) =>
		observedRoom && observedRoom.id === roomId ? { room: observedRoom } : null,
	);
	const fetchMessages = vi.fn(
		async (
			_roomId: number,
		): Promise<{ messages: ChatMessageWithAuthor[] } | null> => ({ messages }),
	);
	const postRead = vi.fn(async () => {});
	const onMention = vi.fn();

	const client = createChatClient({
		fetchRooms,
		fetchRoom,
		fetchMessages,
		postMessage,
		postRead,
		onMention,
		addServerEventListener: (listener) => {
			eventListener = listener;
			return () => {
				eventListener = null;
			};
		},
		readDebounceMs: READ_DEBOUNCE_MS,
	});

	return {
		client,
		fetchRooms,
		fetchRoom,
		fetchMessages,
		postMessage,
		postRead,
		onMention,
		emit: (event: ServerEvent) => eventListener?.(event),
		isListening: () => eventListener !== null,
	};
}

const flush = () => new Promise((resolve) => setTimeout(resolve));
const flushReadDebounce = () =>
	new Promise((resolve) => setTimeout(resolve, READ_DEBOUNCE_MS + 10));

async function startedClient(harness: { client: ChatClient }) {
	harness.client.start(1);
	await flush();
	return harness.client;
}

describe("createChatClient", () => {
	test("start fetches the room list and exposes total unread", async () => {
		const harness = createHarness({
			rooms: [room({ id: 1, unreadCount: 2 }), room({ id: 2, unreadCount: 1 })],
		});
		const client = await startedClient(harness);

		const snapshot = client.getSnapshot();
		expect(snapshot.roomsLoaded).toBe(true);
		expect(snapshot.rooms).toHaveLength(2);
		expect(snapshot.totalUnreadCount).toBe(3);
	});

	test("ensureMessagesLoaded fetches a room's history once", async () => {
		const harness = createHarness({
			messages: [message({ id: 1 }), message({ id: 2 })],
		});
		const client = await startedClient(harness);

		client.ensureMessagesLoaded(1);
		await flush();
		client.ensureMessagesLoaded(1);
		await flush();

		expect(harness.fetchMessages).toHaveBeenCalledTimes(1);
		expect(client.getSnapshot().messagesByRoomId.get(1)).toHaveLength(2);
	});

	test("an incoming message appends to the loaded history and bumps the room's unread count", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		const incoming = message({ id: 5, authorUserId: 2 });
		harness.emit({ kind: "chatMessage", roomId: 1, message: incoming });

		const snapshot = client.getSnapshot();
		expect(snapshot.messagesByRoomId.get(1)).toEqual([incoming]);
		expect(snapshot.rooms[0]).toMatchObject({
			unreadCount: 1,
			latestMessageId: 5,
		});
	});

	test("an incoming message to a room with unloaded history only bumps the unread count", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5 }),
		});

		const snapshot = client.getSnapshot();
		expect(snapshot.messagesByRoomId.has(1)).toBe(false);
		expect(snapshot.totalUnreadCount).toBe(1);
	});

	test("a message the room list already carries isn't counted unread again when its push lands", async () => {
		const harness = createHarness({
			rooms: [room({ unreadCount: 1, latestMessageId: 8 })],
		});
		const client = await startedClient(harness);

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 8 }),
		});
		expect(client.getSnapshot().totalUnreadCount).toBe(1);

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 9 }),
		});
		expect(client.getSnapshot().totalUnreadCount).toBe(2);
	});

	test("a message pushed while the history fetch is in flight survives it landing", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);

		const history = [message({ id: 1 })];
		let landFetch = () => {};
		harness.fetchMessages.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					landFetch = () => resolve({ messages: history });
				}),
		);

		client.ensureMessagesLoaded(1);
		await flush();

		const incoming = message({ id: 5, authorUserId: 2 });
		harness.emit({ kind: "chatMessage", roomId: 1, message: incoming });

		landFetch();
		await flush();

		expect(client.getSnapshot().messagesByRoomId.get(1)).toEqual([
			...history,
			incoming,
		]);
	});

	test("a failed history fetch leaves the room retryable", async () => {
		const harness = createHarness({ messages: [message({ id: 1 })] });
		const client = await startedClient(harness);

		harness.fetchMessages.mockResolvedValueOnce(null);

		client.ensureMessagesLoaded(1);
		await flush();
		expect(client.getSnapshot().messagesByRoomId.has(1)).toBe(false);

		client.ensureMessagesLoaded(1);
		await flush();

		expect(harness.fetchMessages).toHaveBeenCalledTimes(2);
		expect(client.getSnapshot().messagesByRoomId.get(1)).toHaveLength(1);
	});

	test("the user's own message from another device never counts as unread", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5, authorUserId: 1 }),
		});

		expect(client.getSnapshot().totalUnreadCount).toBe(0);
	});

	test("a message to a viewed room is read immediately instead of counting unread", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();
		client.setViewedRoomIds([1]);

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5 }),
		});

		expect(client.getSnapshot().totalUnreadCount).toBe(0);
		await flushReadDebounce();
		expect(harness.postRead).toHaveBeenCalledWith(1, 5);
	});

	test("a room coming into view keeps what was unread for the divider, cleared when nothing was", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5 }),
		});
		client.setViewedRoomIds([1]);

		expect(client.getSnapshot().unreadDividerByRoomId.get(1)).toEqual({
			unreadCount: 1,
			upToMessageId: 5,
		});

		client.setViewedRoomIds([]);
		client.setViewedRoomIds([1]);

		expect(client.getSnapshot().unreadDividerByRoomId.has(1)).toBe(false);
	});

	test("a message mentioning the user alerts, telling whether its room is viewed", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5, contents: "gg <mention-1>" }),
		});
		client.setViewedRoomIds([1]);
		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 6, contents: "<mention-1> again" }),
		});

		expect(harness.onMention.mock.calls).toEqual([
			[{ roomId: 1, roomViewed: false }],
			[{ roomId: 1, roomViewed: true }],
		]);
	});

	test.each([
		{
			why: "the user's own message alerts not",
			messages: [message({ id: 5, authorUserId: 1, contents: "<mention-1>" })],
			alerts: 0,
		},
		{
			why: "a mention of someone else alerts not",
			messages: [message({ id: 5, contents: "<mention-3>" })],
			alerts: 0,
		},
		{
			why: "a repeated delivery alerts once",
			messages: [
				message({ id: 5, contents: "<mention-1>" }),
				message({ id: 5, contents: "<mention-1>" }),
			],
			alerts: 1,
		},
	])("$why", async ({ messages, alerts }) => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		for (const incoming of messages) {
			harness.emit({ kind: "chatMessage", roomId: 1, message: incoming });
		}

		expect(harness.onMention).toHaveBeenCalledTimes(alerts);
	});

	test("a message to a viewed but hidden room counts unread until the room is shown", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();
		client.setHiddenRoomIds([1]);
		client.setViewedRoomIds([1]);

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5 }),
		});

		expect(client.getSnapshot().totalUnreadCount).toBe(1);

		client.setHiddenRoomIds([]);

		expect(client.getSnapshot().totalUnreadCount).toBe(0);
		await flushReadDebounce();
		expect(harness.postRead).toHaveBeenCalledWith(1, 5);
	});

	test("the echo replaces the optimistic pending send with the same publicId", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		client.send(1, {
			publicId: "abcdefghij",
			contents: "hi there",
			author: author(1),
		});
		expect(client.getSnapshot().messagesByRoomId.get(1)).toMatchObject([
			{ publicId: "abcdefghij", pending: true },
		]);

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 7, authorUserId: 1, publicId: "abcdefghij" }),
		});

		const messages = client.getSnapshot().messagesByRoomId.get(1)!;
		expect(messages).toHaveLength(1);
		expect(messages[0]).toMatchObject({ id: 7, publicId: "abcdefghij" });
		expect(messages[0].pending).toBeUndefined();
	});

	test("the POST response reconciles the pending send when the echo is delayed", async () => {
		const sent = message({ id: 7, authorUserId: 1, publicId: "abcdefghij" });
		const harness = createHarness({
			postMessage: vi.fn(async () => ({ message: sent })),
		});
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		client.send(1, {
			publicId: "abcdefghij",
			contents: "hi there",
			author: author(1),
		});
		await flush();

		expect(harness.postMessage).toHaveBeenCalledWith(1, {
			publicId: "abcdefghij",
			contents: "hi there",
		});
		const messages = client.getSnapshot().messagesByRoomId.get(1)!;
		expect(messages).toMatchObject([{ id: 7, publicId: "abcdefghij" }]);
		expect(messages[0].pending).toBeUndefined();
		expect(client.getSnapshot().rooms[0].latestMessageId).toBe(7);
	});

	test.each([
		{ why: "is refused", postMessage: async () => null },
		{
			why: "throws",
			postMessage: async () => {
				throw new Error("network down");
			},
		},
	])(
		"a send whose POST $why stays as a failed pending message",
		async ({ postMessage }) => {
			const harness = createHarness({ postMessage: vi.fn(postMessage) });
			const client = await startedClient(harness);
			client.ensureMessagesLoaded(1);
			await flush();

			client.send(1, {
				publicId: "abcdefghij",
				contents: "hi there",
				author: author(1),
			});
			expect(client.getSnapshot().messagesByRoomId.get(1)).toMatchObject([
				{ pending: true },
			]);
			await flush();

			expect(client.getSnapshot().messagesByRoomId.get(1)).toMatchObject([
				{ publicId: "abcdefghij", pending: true, failed: true },
			]);
		},
	);

	test("retrying a failed send posts it again under the same publicId and settles it", async () => {
		const sent = message({ id: 7, authorUserId: 1, publicId: "abcdefghij" });
		const postMessage = vi
			.fn<() => Promise<{ message: ChatMessageWithAuthor } | null>>()
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({ message: sent });
		const harness = createHarness({ postMessage });
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		client.send(1, {
			publicId: "abcdefghij",
			contents: "hi there",
			author: author(1),
		});
		await flush();
		client.retry(1, "abcdefghij");

		expect(client.getSnapshot().messagesByRoomId.get(1)).toMatchObject([
			{ pending: true, failed: false },
		]);
		await flush();

		expect(postMessage).toHaveBeenLastCalledWith(1, {
			publicId: "abcdefghij",
			contents: "hi there",
		});
		const messages = client.getSnapshot().messagesByRoomId.get(1)!;
		expect(messages).toMatchObject([{ id: 7, publicId: "abcdefghij" }]);
		expect(messages[0].pending).toBeUndefined();
	});

	test("optimistic sends appended while the history fetch is in flight are kept", async () => {
		const harness = createHarness({ messages: [message({ id: 1 })] });
		const client = await startedClient(harness);

		client.ensureMessagesLoaded(1);
		client.send(1, {
			publicId: "abcdefghij",
			contents: "raced",
			author: author(1),
		});
		await flush();

		expect(client.getSnapshot().messagesByRoomId.get(1)).toMatchObject([
			{ id: 1 },
			{ publicId: "abcdefghij", pending: true },
		]);
	});

	test("a message for an unknown room refetches the room list", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		expect(harness.fetchRooms).toHaveBeenCalledTimes(1);

		harness.emit({
			kind: "chatMessage",
			roomId: 999,
			message: message({ id: 5, roomId: 999 }),
		});
		await flush();

		expect(harness.fetchRooms).toHaveBeenCalledTimes(2);
		expect(client.getSnapshot().roomsLoaded).toBe(true);
	});

	test("a message arriving mid-refetch survives the refetch's older snapshot", async () => {
		const harness = createHarness({
			rooms: [room({ id: 1, latestMessageId: 10 })],
		});
		const client = await startedClient(harness);

		let landRefetch = () => {};
		harness.fetchRooms.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					landRefetch = () =>
						resolve({ rooms: [room({ id: 1, latestMessageId: 10 })] });
				}),
		);

		harness.emit({ kind: "roomsChanged" });
		await flush();
		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 11 }),
		});
		await flush();
		landRefetch();
		await flush();

		expect(client.getSnapshot().totalUnreadCount).toBe(1);
	});

	test("a refetch asked for while one is in flight fetches again after it", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);

		let landRefetch = () => {};
		harness.fetchRooms.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					landRefetch = () => resolve({ rooms: [room()] });
				}),
		);

		void client.refreshRooms();
		void client.refreshRooms();
		landRefetch();
		await flush();

		expect(harness.fetchRooms).toHaveBeenCalledTimes(3);
	});

	test("a message arriving before the first rooms fetch lands brings its room in", async () => {
		const harness = createHarness({ rooms: [] });
		let landFirstFetch = () => {};
		harness.fetchRooms.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					landFirstFetch = () => resolve({ rooms: [] });
				}),
		);

		harness.client.start(1);
		await flush();
		harness.emit({
			kind: "chatMessage",
			roomId: 2,
			message: message({ id: 5, roomId: 2 }),
		});
		await flush();

		harness.fetchRooms.mockResolvedValue({
			rooms: [room({ id: 2, unreadCount: 1, latestMessageId: 5 })],
		});
		landFirstFetch();
		await flush();

		expect(harness.client.getSnapshot().totalUnreadCount).toBe(1);
	});

	test("further messages for a room that stayed unknown after the refetch do not refetch again", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);

		// an observed room (moderation view) is never in the user's room list
		harness.emit({
			kind: "chatMessage",
			roomId: 999,
			message: message({ id: 5, roomId: 999 }),
		});
		await flush();
		harness.emit({
			kind: "chatMessage",
			roomId: 999,
			message: message({ id: 6, roomId: 999 }),
		});
		await flush();

		expect(harness.fetchRooms).toHaveBeenCalledTimes(2);
		expect(client.getSnapshot().rooms).toHaveLength(1);
	});

	test("a room that arrived in the list refetches again if it later goes unknown", async () => {
		const harness = createHarness();
		await startedClient(harness);

		harness.emit({
			kind: "chatMessage",
			roomId: 2,
			message: message({ id: 5, roomId: 2 }),
		});
		await flush();
		expect(harness.fetchRooms).toHaveBeenCalledTimes(2);

		// the refetch now knows the room...
		harness.fetchRooms.mockResolvedValue({ rooms: [room({ id: 2 })] });
		harness.emit({ kind: "roomsChanged" });
		await flush();

		// ...and once it drops out again, a message for it refetches once more
		harness.fetchRooms.mockResolvedValue({ rooms: [room({ id: 1 })] });
		harness.emit({ kind: "roomsChanged" });
		await flush();
		harness.emit({
			kind: "chatMessage",
			roomId: 2,
			message: message({ id: 6, roomId: 2 }),
		});
		await flush();

		expect(harness.fetchRooms).toHaveBeenCalledTimes(5);
	});

	test("a route room outside the user's list is held as observed without a fetch", async () => {
		const observed = room({ id: 50, url: "/to/2/matches/2" });
		const harness = createHarness();
		const client = await startedClient(harness);

		client.applyRouteRooms([routeRoom(observed)]);
		client.applyRouteRooms([routeRoom(observed)]);

		expect(harness.fetchRoom).not.toHaveBeenCalled();
		expect(client.getSnapshot().roomsById.get(50)).toMatchObject({ id: 50 });
		expect(client.getSnapshot().rooms).toHaveLength(1);
		expect([...client.getSnapshot().observedRoomIds]).toEqual([50]);
	});

	test("an observed room starts with no unread of its own", async () => {
		const observed = room({ id: 50, unreadCount: 12 });
		const harness = createHarness();
		const client = await startedClient(harness);

		client.applyRouteRooms([routeRoom(observed)]);

		expect(client.getSnapshot().roomsById.get(50)?.unreadCount).toBe(0);
		expect(client.getSnapshot().totalUnreadCount).toBe(0);
	});

	test("an observed room the page embeds counts unread while out of sight, outside the total", async () => {
		const embedded = room({ id: 50, unreadCount: 2 });
		const harness = createHarness();
		const client = await startedClient(harness);

		client.applyRouteRooms([
			{ autoOpen: false, embedded: true, room: embedded, messages: [] },
		]);
		harness.emit({
			kind: "chatMessage",
			roomId: 50,
			message: message({ id: 5, roomId: 50 }),
		});
		await flush();

		expect(client.getSnapshot().roomsById.get(50)?.unreadCount).toBe(3);
		expect(client.getSnapshot().totalUnreadCount).toBe(0);
	});

	test("a route room already in the user's list stays listed with the list's unread", async () => {
		const harness = createHarness({ rooms: [room({ id: 1, unreadCount: 4 })] });
		const client = await startedClient(harness);

		client.applyRouteRooms([routeRoom(room({ id: 1, unreadCount: 0 }))]);

		expect(client.getSnapshot().observedRoomIds.size).toBe(0);
		expect(client.getSnapshot().totalUnreadCount).toBe(4);
	});

	test("a message to an observed room appends without counting unread or refetching the list", async () => {
		const observed = room({ id: 50 });
		const harness = createHarness();
		const client = await startedClient(harness);
		client.applyRouteRooms([routeRoom(observed)]);
		client.ensureMessagesLoaded(50);
		await flush();

		harness.emit({
			kind: "chatMessage",
			roomId: 50,
			message: message({ id: 5, roomId: 50 }),
		});
		await flush();

		expect(client.getSnapshot().messagesByRoomId.get(50)).toHaveLength(1);
		expect(client.getSnapshot().totalUnreadCount).toBe(0);
		expect(client.getSnapshot().roomsById.get(50)?.latestMessageId).toBe(5);
		expect(harness.fetchRooms).toHaveBeenCalledTimes(1);
	});

	test("a rooms refetch keeps the held history of an observed room", async () => {
		const observed = room({ id: 50 });
		const harness = createHarness({
			messages: [message({ id: 1, roomId: 50 })],
		});
		const client = await startedClient(harness);
		client.applyRouteRooms([routeRoom(observed)]);
		client.ensureMessagesLoaded(50);
		await flush();

		harness.emit({ kind: "roomsChanged" });
		await flush();

		expect(client.getSnapshot().messagesByRoomId.has(50)).toBe(true);
	});

	test("reopening an observed room refetches its history", async () => {
		const observed = room({ id: 50 });
		const harness = createHarness({
			messages: [message({ id: 1, roomId: 50 })],
		});
		const client = await startedClient(harness);
		client.applyRouteRooms([routeRoom(observed)]);
		client.ensureMessagesLoaded(50);
		await flush();

		harness.fetchMessages.mockResolvedValue({
			messages: [
				message({ id: 1, roomId: 50 }),
				message({ id: 2, roomId: 50 }),
			],
		});
		client.ensureMessagesLoaded(50);
		await flush();

		// nothing was pushed to the observer while the room's page was not open
		expect(harness.fetchMessages).toHaveBeenCalledTimes(2);
		expect(client.getSnapshot().messagesByRoomId.get(50)).toHaveLength(2);
	});

	test("coming back to an observed room's route refetches the history its cached query predates", async () => {
		const observed = room({ id: 50 });
		const cachedRouteRooms = [
			routeRoom(observed, [message({ id: 1, roomId: 50 })]),
		];
		const harness = createHarness({
			messages: [
				message({ id: 1, roomId: 50 }),
				message({ id: 2, roomId: 50 }),
			],
		});
		const client = await startedClient(harness);

		client.applyRouteRooms(cachedRouteRooms);
		client.applyRouteRooms(cachedRouteRooms);
		await flush();
		expect(harness.fetchMessages).not.toHaveBeenCalled();

		client.applyRouteRooms([]);
		client.applyRouteRooms(cachedRouteRooms);
		await flush();

		expect(harness.fetchMessages).toHaveBeenCalledTimes(1);
		expect(
			client
				.getSnapshot()
				.messagesByRoomId.get(50)
				?.map((m) => m.id),
		).toEqual([1, 2]);
	});

	test("coming back to the route of a room of the user's own trusts the held history", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		const routeRooms = [routeRoom(room(), [message({ id: 1 })])];

		client.applyRouteRooms(routeRooms);
		client.applyRouteRooms([]);
		client.applyRouteRooms(routeRooms);
		await flush();

		expect(harness.fetchMessages).not.toHaveBeenCalled();
	});

	test("an observed room the user's list later carries is superseded by the list version", async () => {
		const observed = room({ id: 50 });
		const harness = createHarness();
		const client = await startedClient(harness);
		client.applyRouteRooms([routeRoom(observed)]);
		expect(client.getSnapshot().rooms).toHaveLength(1);

		harness.fetchRooms.mockResolvedValue({
			rooms: [room({ id: 1 }), room({ id: 50, unreadCount: 3 })],
		});
		harness.emit({ kind: "roomsChanged" });
		await flush();

		expect(client.getSnapshot().rooms.map((each) => each.id)).toEqual([1, 50]);
		expect(client.getSnapshot().totalUnreadCount).toBe(3);
		expect(client.getSnapshot().observedRoomIds.size).toBe(0);
	});

	test("start does not fetch a room list a query already supplied", async () => {
		const harness = createHarness();
		harness.client.applyRoomList([room({ id: 1, unreadCount: 2 })]);

		const client = await startedClient(harness);

		expect(harness.fetchRooms).not.toHaveBeenCalled();
		expect(client.getSnapshot().roomsLoaded).toBe(true);
		expect(client.getSnapshot().totalUnreadCount).toBe(2);
	});

	test("a route room's history arrives without a fetch and keeps what was pushed since", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);

		client.applyRouteRooms([
			routeRoom(room(), [message({ id: 1 }), message({ id: 2 })]),
		]);
		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 3 }),
		});
		// a revalidation's snapshot taken before the push
		client.applyRouteRooms([
			routeRoom(room(), [message({ id: 1 }), message({ id: 2 })]),
		]);
		client.ensureMessagesLoaded(1);
		await flush();

		expect(harness.fetchMessages).not.toHaveBeenCalled();
		expect(
			client
				.getSnapshot()
				.messagesByRoomId.get(1)
				?.map((each) => each.id),
		).toEqual([1, 2, 3]);
	});

	test("a route room's empty history counts as loaded", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);

		client.applyRouteRooms([routeRoom(room(), [])]);
		client.ensureMessagesLoaded(1);
		await flush();

		expect(harness.fetchMessages).not.toHaveBeenCalled();
		expect(client.getSnapshot().messagesByRoomId.get(1)).toEqual([]);
	});

	test("a history snapshot saying nothing new leaves the held one untouched", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.applyRouteRooms([routeRoom(room(), [message({ id: 1 })])]);
		const held = client.getSnapshot().messagesByRoomId.get(1);

		client.applyRouteRooms([routeRoom(room(), [message({ id: 1 })])]);

		expect(client.getSnapshot().messagesByRoomId.get(1)).toBe(held);
	});

	test("a pending send survives a route history snapshot", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.applyRouteRooms([routeRoom(room(), [])]);
		client.send(1, {
			publicId: "pending-1",
			contents: "hi",
			author: author(1),
		});

		client.applyRouteRooms([routeRoom(room(), [message({ id: 1 })])]);

		expect(
			client
				.getSnapshot()
				.messagesByRoomId.get(1)
				?.map((each) => each.publicId),
		).toEqual(["public-1", "pending-1"]);
	});

	test("a roomsChanged event refetches the room list", async () => {
		const harness = createHarness();
		await startedClient(harness);

		harness.emit({ kind: "roomsChanged" });
		await flush();

		expect(harness.fetchRooms).toHaveBeenCalledTimes(2);
	});

	test("a system message triggers a room list refetch, tracking the owner state change it accompanies", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();
		expect(harness.fetchRooms).toHaveBeenCalledTimes(1);

		harness.fetchRooms.mockResolvedValue({
			rooms: [room({ inactive: true })],
		});
		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5, type: "SCORE_CONFIRMED", contents: null }),
		});
		await flush();

		expect(harness.fetchRooms).toHaveBeenCalledTimes(2);
		expect(client.getSnapshot().rooms[0].inactive).toBe(true);
	});

	test("a rooms refetch drops the held history of a room the user lost access to", async () => {
		const harness = createHarness({
			messages: [message({ id: 1 })],
		});
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();
		expect(client.getSnapshot().messagesByRoomId.has(1)).toBe(true);

		harness.fetchRooms.mockResolvedValue({ rooms: [] });
		harness.emit({ kind: "roomsChanged" });
		await flush();

		expect(client.getSnapshot().rooms).toEqual([]);
		expect(client.getSnapshot().messagesByRoomId.has(1)).toBe(false);
	});

	test("markRead zeroes the unread count and debounces a single read POST for the newest message", async () => {
		const harness = createHarness({
			rooms: [
				room({ unreadCount: 2, latestMessageId: 8, latestMessageAt: LONG_AGO }),
			],
		});
		const client = await startedClient(harness);

		client.markRead(1);
		client.markRead(1);
		expect(client.getSnapshot().totalUnreadCount).toBe(0);

		await flushReadDebounce();
		expect(harness.postRead).toHaveBeenCalledTimes(1);
		expect(harness.postRead).toHaveBeenCalledWith(1, 8);
	});

	test("flushReads posts the debounced read indicators right away", async () => {
		const harness = createHarness({
			rooms: [
				room({ unreadCount: 2, latestMessageId: 8, latestMessageAt: LONG_AGO }),
			],
		});
		const client = await startedClient(harness);

		client.markRead(1);
		client.flushReads();

		expect(harness.postRead).toHaveBeenCalledWith(1, 8);

		// the debounce it flushed has nothing left to post
		await flushReadDebounce();
		expect(harness.postRead).toHaveBeenCalledTimes(1);
	});

	test("markAllRead drops the divider and posts the read for the newest message right away", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();
		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5 }),
		});
		client.setViewedRoomIds([1]);

		client.markAllRead(1);

		expect(client.getSnapshot().unreadDividerByRoomId.has(1)).toBe(false);
		expect(harness.postRead).toHaveBeenCalledWith(1, 5);
	});

	test("reading a room in another tab clears its unread count", async () => {
		const harness = createHarness({
			rooms: [
				room({ unreadCount: 2, latestMessageId: 8, latestMessageAt: LONG_AGO }),
			],
		});
		const client = await startedClient(harness);

		harness.emit({ kind: "roomRead", roomId: 1, lastSeenMessageId: 8 });

		expect(client.getSnapshot().totalUnreadCount).toBe(0);
		expect(harness.fetchRooms).toHaveBeenCalledTimes(1);
	});

	test("reading a room in another tab before its newest message refetches the unread count", async () => {
		const harness = createHarness({
			rooms: [
				room({ unreadCount: 2, latestMessageId: 8, latestMessageAt: LONG_AGO }),
			],
		});
		const client = await startedClient(harness);
		harness.fetchRooms.mockResolvedValue({
			rooms: [
				room({ unreadCount: 1, latestMessageId: 8, latestMessageAt: LONG_AGO }),
			],
		});

		harness.emit({ kind: "roomRead", roomId: 1, lastSeenMessageId: 7 });
		await flush();

		expect(client.getSnapshot().totalUnreadCount).toBe(1);
	});

	test("a rooms refetch cannot resurrect the unread count of a locally read room", async () => {
		const harness = createHarness({
			rooms: [
				room({ unreadCount: 2, latestMessageId: 8, latestMessageAt: LONG_AGO }),
			],
		});
		const client = await startedClient(harness);

		client.markRead(1);
		await client.refreshRooms();

		expect(client.getSnapshot().totalUnreadCount).toBe(0);
	});

	test("catchUp refetches the room list and every loaded history", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		client.catchUp();
		await flush();

		expect(harness.fetchRooms).toHaveBeenCalledTimes(2);
		expect(harness.fetchMessages).toHaveBeenCalledTimes(2);
	});

	test("stop resets held data and stops listening to events", async () => {
		const harness = createHarness({ rooms: [room({ unreadCount: 1 })] });
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		client.stop();

		const snapshot = client.getSnapshot();
		expect(snapshot.roomsLoaded).toBe(false);
		expect(snapshot.rooms).toEqual([]);
		expect(snapshot.messagesByRoomId.size).toBe(0);
		expect(harness.isListening()).toBe(false);
	});

	test("persisted messages stay ordered by id when echoes arrive out of order", async () => {
		const harness = createHarness();
		const client = await startedClient(harness);
		client.ensureMessagesLoaded(1);
		await flush();

		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 5 }),
		});
		harness.emit({
			kind: "chatMessage",
			roomId: 1,
			message: message({ id: 3 }),
		});

		expect(
			client
				.getSnapshot()
				.messagesByRoomId.get(1)
				?.map((m) => m.id),
		).toEqual([3, 5]);
	});
});

describe("snapshotFromQueryData", () => {
	test("holds the query data the way the live client will", () => {
		const snapshot = snapshotFromQueryData(
			[room({ id: 1, unreadCount: 2 })],
			[
				routeRoom(room({ id: 1, unreadCount: 0 }), [message({ id: 1 })]),
				routeRoom(room({ id: 50, unreadCount: 7 }), [
					message({ id: 2, roomId: 50 }),
				]),
			],
		);

		expect(snapshot.roomsLoaded).toBe(true);
		expect(snapshot.rooms.map((each) => each.id)).toEqual([1]);
		expect(snapshot.totalUnreadCount).toBe(2);
		expect([...snapshot.observedRoomIds]).toEqual([50]);
		expect(snapshot.messagesByRoomId.get(1)).toHaveLength(1);
		expect(snapshot.messagesByRoomId.get(50)).toHaveLength(1);
	});
});
