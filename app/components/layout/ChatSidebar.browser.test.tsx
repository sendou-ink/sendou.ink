import { expect, test, vi } from "vitest";
import type { ChatRoomListItem } from "~/features/chat/chat-types";
import { render } from "~/utils/test-render";
import { ChatSidebar } from "./ChatSidebar";
import styles from "./ChatSidebar.module.css";

const ROOM = {
	id: 1,
	type: "TOURNAMENT_TEAM",
	titleParams: { teamName: "Team Olive", tournamentName: "In The Zone" },
	participantUserIds: [],
	participants: [],
	unreadCount: 0,
	expiresAt: Temporal.Now.instant().add({ hours: 1 }),
	canPost: true,
	url: null,
	imageUrl: null,
} as unknown as ChatRoomListItem;

vi.mock("~/features/chat/ChatProvider", () => ({
	useChatContext: () => ({
		activeRoomIds: () => [ROOM.id],
		roomsLoaded: () => true,
		rooms: () => [ROOM],
		roomForId: () => ROOM,
		messagesForRoom: () => [],
		unreadDividerForRoom: () => null,
	}),
	useCurrentRouteChatRooms: () => () => [],
}));

vi.mock("~/features/chat/components/Chat", () => ({
	Chat: () => {
		throw new Error("Failed to fetch dynamically imported module");
	},
}));

test("a message view that can't be loaded leaves the rest of the sidebar working", async () => {
	const onClose = vi.fn();
	const screen = await render(() => <ChatSidebar onClose={onClose} />);

	await expect
		.element(screen.getByRole("button", { name: "Refresh page" }))
		.toBeVisible();
	screen.container
		.querySelector<HTMLButtonElement>(`.${styles.closeButton}`)!
		.click();
	expect(onClose).toHaveBeenCalledOnce();
});
