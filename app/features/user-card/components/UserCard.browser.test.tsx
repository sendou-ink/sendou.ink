import { query } from "@solidjs/router";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import { UserCardsProvider } from "../UserCardsProvider";
import type { UserCardData } from "../user-card-types";
import { AnchoredUserCard, UserCard } from "./UserCard";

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
	freeAgentPostId: null,
	stream: null,
	privateNote: null,
	stats: [],
};

const server = vi.hoisted(() => ({
	sentFriendRequest: false,
	friendshipCalls: 0,
	userCardCalls: [] as number[][],
	cards: {} as Record<number, unknown>,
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

		return server.cards;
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
	server.cards = {};
	vi.restoreAllMocks();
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
		expect(server.userCardCalls).toEqual([[SHOWN_CARD.id]]);
	});

	test("a card loaded on its press is loaded again when opened after a while", async () => {
		server.cards = { [SHOWN_CARD.id]: { ...SHOWN_CARD, shortBio: "Old bio" } };
		const screen = await render(
			() => (
				<UserCardsProvider>
					<UserCard userId={SHOWN_CARD.id}>Shown user</UserCard>
				</UserCardsProvider>
			),
			{ user: VIEWER as unknown as LoggedInUser },
		);
		const trigger = screen.getByRole("button", { name: "Shown user" });
		await trigger.click();
		await expect.element(screen.getByText("Old bio")).toBeVisible();
		await userEvent.keyboard("{Escape}");
		await trigger.click();
		await expect.element(screen.getByText("Old bio")).toBeVisible();
		await userEvent.keyboard("{Escape}");
		expect(server.userCardCalls).toHaveLength(1);

		server.cards = { [SHOWN_CARD.id]: { ...SHOWN_CARD, shortBio: "New bio" } };
		passMinutes(10);
		await trigger.click();

		await expect.element(screen.getByText("New bio")).toBeVisible();
		expect(server.userCardCalls).toHaveLength(2);
	});
});

describe("AnchoredUserCard", () => {
	test("is loaded again when opened after a while", async () => {
		server.cards = { [SHOWN_CARD.id]: { ...SHOWN_CARD, shortBio: "Old bio" } };
		const [isOpen, setIsOpen] = createSignal(true);
		let anchor: HTMLDivElement | undefined;
		const screen = await render(
			() => (
				<UserCardsProvider>
					<div ref={anchor}>Anchor</div>
					<AnchoredUserCard
						userId={SHOWN_CARD.id}
						isOpen={isOpen()}
						onOpenChange={setIsOpen}
						triggerRef={() => anchor}
					/>
				</UserCardsProvider>
			),
			{ user: VIEWER as unknown as LoggedInUser },
		);
		await expect.element(screen.getByText("Old bio")).toBeVisible();
		setIsOpen(false);
		flush();

		server.cards = { [SHOWN_CARD.id]: { ...SHOWN_CARD, shortBio: "New bio" } };
		passMinutes(10);
		setIsOpen(true);
		flush();

		await expect.element(screen.getByText("New bio")).toBeVisible();
		expect(server.userCardCalls).toHaveLength(2);
	});
});

function passMinutes(minutes: number) {
	const now = Temporal.Now.instant().epochMilliseconds;
	vi.spyOn(Date, "now").mockReturnValue(now + minutes * 60 * 1000);
}

function renderCard() {
	server.cards = { [SHOWN_CARD.id]: SHOWN_CARD };

	return render(
		() => (
			<UserCardsProvider>
				<UserCard userId={SHOWN_CARD.id}>Shown user</UserCard>
			</UserCardsProvider>
		),
		{ user: VIEWER as unknown as LoggedInUser },
	);
}
