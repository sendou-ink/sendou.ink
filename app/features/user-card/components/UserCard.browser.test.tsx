import { query } from "@solidjs/router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import type { UserCardData } from "../user-card-types";
import { UserCard } from "./UserCard";

const VIEWER = { id: 1, username: "Viewer", roles: [] };
const SHOWN_CARD: UserCardData = {
	id: 2,
	username: "Shown user",
	avatar: null,
	customUrl: null,
	pronouns: null,
	banner: { type: "COLOR", hexCode: "#000000" },
	shortBio: null,
	isPlaceholder: false,
	customTheme: null,
	friendCode: null,
	freeAgentPostId: null,
	stream: null,
	privateNote: null,
	stats: [],
};

const server = vi.hoisted(() => ({
	sentFriendRequest: false,
	friendshipCalls: 0,
	userCardCalls: [] as number[][],
}));

vi.mock("../api/user-card-friendship-queries", () => ({
	userCardFriendship: async () => {
		server.friendshipCalls++;

		return {
			isFriend: false,
			sentFriendRequest: server.sentFriendRequest,
			incomingFriendRequestId: null,
			mutualFriends: [],
		};
	},
}));
vi.mock("../api/user-card-queries", () => ({
	userCards: async (userIds: number[]) => {
		server.userCardCalls.push(userIds);

		return {};
	},
}));
vi.mock("~/features/friends/api/friends-mutations", () => ({
	sendFriendRequest: async () => {
		server.sentFriendRequest = true;

		return true;
	},
	acceptFriendRequest: async () => true,
}));

afterEach(() => {
	query.clear();
	server.sentFriendRequest = false;
	server.friendshipCalls = 0;
	server.userCardCalls = [];
});

describe("UserCard", () => {
	test("a card opened again shows the friend request sent from it as pending", async () => {
		const screen = await renderCard();

		await screen.getByRole("button", { name: "Shown user" }).click();
		await screen.getByRole("button", { name: "Send friend request" }).click();
		await expect
			.element(screen.getByRole("button", { name: "Friend request pending" }))
			.toBeVisible();
		await expect.poll(() => server.friendshipCalls).toBe(2);

		await userEvent.keyboard("{Escape}");
		await screen.getByRole("button", { name: "Shown user" }).click();

		await expect
			.element(screen.getByRole("button", { name: "Friend request pending" }))
			.toBeVisible();
		expect(
			screen.getByRole("button", { name: "Send friend request" }).elements(),
		).toEqual([]);
	});

	test("closing the card opened for the first time returns focus to its trigger", async () => {
		const screen = await renderCard();
		const trigger = screen.getByRole("button", { name: "Shown user" });

		await trigger.click();
		await expect
			.element(screen.getByRole("button", { name: "Send friend request" }))
			.toBeVisible();
		await userEvent.keyboard("{Escape}");

		await expect.element(trigger).toHaveFocus();
	});

	test("the press that opens the card for the first time has no default action left to press its new trigger", async () => {
		const presses: MouseEvent[] = [];
		const onPress = (event: MouseEvent) => presses.push(event);
		window.addEventListener("click", onPress);
		const screen = await renderCard();

		await screen.getByRole("button", { name: "Shown user" }).click();
		await expect
			.element(screen.getByRole("button", { name: "Send friend request" }))
			.toBeVisible();
		window.removeEventListener("click", onPress);

		expect(presses.map((press) => press.defaultPrevented)).toEqual([true]);
	});

	test("closing the note dialog without saving loads nothing", async () => {
		const screen = await renderCard();

		await screen.getByRole("button", { name: "Shown user" }).click();
		await screen.getByRole("button", { name: "Edit private note" }).click();
		await expect.element(screen.getByRole("dialog")).toBeVisible();

		await userEvent.keyboard("{Escape}");

		await expect.poll(() => screen.getByRole("dialog").elements()).toEqual([]);
		expect(server.userCardCalls).toEqual([]);
	});
});

function renderCard() {
	return render(() => <UserCard data={SHOWN_CARD}>Shown user</UserCard>, {
		user: VIEWER as unknown as LoggedInUser,
	});
}
