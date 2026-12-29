import { createSignal, flush, Loading, Show } from "solid-js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import { ChatProvider } from "~/features/chat/ChatProvider";
import { chatClient } from "~/features/chat/chat-client";
import type { ChatRoomListItem } from "~/features/chat/chat-types";
import { StaticMatchesProvider } from "~/modules/page-routes/matches";
import { render } from "~/utils/test-render";
import { HelpdeskConversation } from "./HelpdeskConversation";

vi.mock("~/features/events/events-client", () => ({
	eventsClient: {
		subscribeTopic: () => () => {},
		addEventListener: () => () => {},
	},
}));
vi.mock("~/features/events/events-hooks", () => ({
	useEventsConnection: () => {},
	useEventStreamCatchUp: () => {},
	useServerEventListener: () => {},
}));
vi.mock("~/features/presence/presence-hooks", () => ({
	usePresenceActivityPings: () => {},
}));
vi.mock("~/features/chat/chat-hooks", () => ({
	useHoldRevalidationsDuringSubmissions: () => {},
	useIsAttending: () => () => true,
	useServerRevalidationEvents: () => {},
}));
vi.mock("~/features/chat/components/Chat", () => ({ Chat: () => null }));
vi.mock("../api/helpdesk-mutations", () => ({ addFirstNote: async () => {} }));

const HANDLER = { id: 1, username: "Handler" } as LoggedInUser;
const THREAD_ROOM_ID = 61;
const NOTES_ROOM_ID = 62;

describe("HelpdeskConversation", () => {
	beforeEach(() => {
		vi.spyOn(window, "fetch").mockResolvedValue(Response.json({ rooms: [] }));
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	test("reads the thread but not the notes behind the other tab as the post opens", async () => {
		await renderPost();

		await expect.poll(() => unreadCountOf(THREAD_ROOM_ID)).toBe(0);
		expect(unreadCountOf(NOTES_ROOM_ID)).toBe(3);
	});

	test("reads neither while out of sight, and only the thread once in sight", async () => {
		const { setIsOutOfSight } = await renderPost({ isOutOfSight: true });

		await expect.poll(() => unreadCountOf(THREAD_ROOM_ID)).toBe(2);
		setIsOutOfSight(false);
		flush();

		await expect.poll(() => unreadCountOf(THREAD_ROOM_ID)).toBe(0);
		expect(unreadCountOf(NOTES_ROOM_ID)).toBe(3);
	});

	test("reads the notes as their tab is opened", async () => {
		const { screen } = await renderPost();

		await screen.getByTestId("helpdesk-note-tab").click();

		await expect.poll(() => unreadCountOf(NOTES_ROOM_ID)).toBe(0);
	});

	test("leaves the notes unread as the post is left", async () => {
		const { setIsShown } = await renderPost();
		await expect.poll(() => unreadCountOf(THREAD_ROOM_ID)).toBe(0);

		setIsShown(false);
		flush();

		expect(unreadCountOf(NOTES_ROOM_ID)).toBe(3);
	});
});

async function renderPost(options: { isOutOfSight?: boolean } = {}) {
	const [isOutOfSight, setIsOutOfSight] = createSignal(
		options.isOutOfSight ?? false,
	);
	const [isShown, setIsShown] = createSignal(true);
	const chatRooms = async () => [
		embeddedRoom({ id: THREAD_ROOM_ID, unreadCount: 2 }),
		embeddedRoom({ id: NOTES_ROOM_ID, unreadCount: 3 }),
	];

	const screen = await render(
		() => (
			<Show when={isShown()}>
				<HelpdeskConversation
					postId={1}
					threadRoomId={THREAD_ROOM_ID}
					notesRoomId={NOTES_ROOM_ID}
					requesterUsername="Requester"
					canHandle
					canAnswer
					isResolved={false}
					isOutOfSight={isOutOfSight()}
				/>
			</Show>
		),
		{
			user: HANDLER,
			wrapper: (props) => (
				<StaticMatchesProvider
					matches={[
						{
							id: "helpdesk-post",
							params: {},
							breadcrumb: undefined,
							info: { chatRooms } as never,
						},
					]}
				>
					<Loading>
						<ChatProvider user={HANDLER}>{props.children}</ChatProvider>
					</Loading>
				</StaticMatchesProvider>
			),
		},
	);

	return { screen, setIsOutOfSight, setIsShown };
}

const unreadCountOf = (roomId: number) =>
	chatClient.getSnapshot().roomsById.get(roomId)?.unreadCount;

function embeddedRoom(room: { id: number; unreadCount: number }) {
	return {
		autoOpen: false,
		embedded: true,
		messages: [],
		room: {
			type: "HELPDESK",
			titleParams: {},
			url: null,
			imageUrl: null,
			participantUserIds: [1, 2],
			participants: [],
			noteSentimentByUserId: {},
			labelByUserId: {},
			expiresAt: 4_000_000_000,
			inactive: false,
			canPost: true,
			latestMessageId: 10,
			latestMessageAt: null,
			voiceJoinable: false,
			...room,
		} as unknown as ChatRoomListItem,
	};
}
