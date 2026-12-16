import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import type { UserCardData } from "~/features/user-card/user-card-types";
import type { LoggedInUser } from "~/root-loader.server";
import { render } from "~/utils/test-render";
import { FriendMenu } from "./FriendMenu";

const VIEWER = {
	id: 1,
	username: "Sendou",
	roles: [],
} as unknown as LoggedInUser;
const FRIEND = { id: 2, username: "Alice" };

// stands in for the server function the tab's user card store loads cards with
const userCardsServer = vi.hoisted(() => ({
	onLoad: undefined as (() => void) | undefined,
}));

vi.mock("~/features/user-card/api/user-card-queries", () => ({
	userCards: async (userIds: number[]) => {
		userCardsServer.onLoad?.();

		return userIds.includes(FRIEND.id) ? { [FRIEND.id]: userCardData() } : {};
	},
}));

afterEach(() => {
	vi.restoreAllMocks();
});

describe("FriendMenu", () => {
	test("the user card item opens the friend's card, fetched once", async () => {
		const onUserCardLoad = vi.fn();
		const screen = await renderFriendMenu(onUserCardLoad);

		await screen.getByRole("button", { name: "Alice" }).click();
		await screen.getByRole("menuitem", { name: "View user card" }).click();
		const card = screen.getByRole("dialog", { name: "Alice" });
		await expect.element(card.getByText("Bio of Alice")).toBeVisible();

		await userEvent.keyboard("{Escape}");
		await expect
			.element(screen.getByText("Bio of Alice"))
			.not.toBeInTheDocument();

		await screen.getByRole("button", { name: "Alice" }).click();
		await screen.getByRole("menuitem", { name: "View user card" }).click();
		await expect.element(card.getByText("Bio of Alice")).toBeVisible();
		expect(onUserCardLoad).toHaveBeenCalledTimes(1);
	});

	test("keeps the user page item", async () => {
		const screen = await renderFriendMenu();

		await screen.getByRole("button", { name: "Alice" }).click();

		await expect
			.element(screen.getByRole("menuitem", { name: "View user page" }))
			.toHaveAttribute("href", "/u/alice");
	});

	test("marks a pinned friend with a pin on their avatar", async () => {
		const screen = await renderFriendMenu(undefined, { showPinBadge: true });

		await expect
			.element(screen.getByRole("img", { name: "Pinned" }))
			.toBeVisible();
	});

	test("shows no pin unless asked to", async () => {
		const screen = await renderFriendMenu();

		await expect
			.element(screen.getByRole("button", { name: "Alice" }))
			.toBeVisible();
		await expect
			.element(screen.getByRole("img", { name: "Pinned" }))
			.not.toBeInTheDocument();
	});
});

function renderFriendMenu(
	onUserCardLoad?: () => void,
	{ showPinBadge = false }: { showPinBadge?: boolean } = {},
) {
	stubUserCardRoutes(onUserCardLoad);

	return render(
		() => (
			<FriendMenu
				id={FRIEND.id}
				avatar={null}
				name={FRIEND.username}
				subtitle={null}
				badge={null}
				url="/u/alice"
				activityType={null}
				matchId={null}
				tournamentId={null}
				lobbyId={null}
				stream={null}
				showPinBadge={showPinBadge}
			/>
		),
		{ user: VIEWER },
	);
}

// the card loads through `userCardsServer`, the friendship from a resource route stubbed here
function stubUserCardRoutes(onUserCardLoad?: () => void) {
	userCardsServer.onLoad = onUserCardLoad;
	const originalFetch = window.fetch.bind(window);
	vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
		const { pathname } = new URL(
			input instanceof Request ? input.url : String(input),
			window.location.href,
		);
		if (pathname === `/user-card/${FRIEND.id}/friendship`) {
			return Response.json({
				isFriend: true,
				sentFriendRequest: false,
				incomingFriendRequestId: null,
				mutualFriends: [],
			});
		}

		return originalFetch(input, init);
	});
}

function userCardData(): UserCardData {
	return {
		...FRIEND,
		avatar: null,
		customUrl: null,
		pronouns: null,
		banner: { type: "COLOR", hexCode: "#000000" },
		shortBio: "Bio of Alice",
		isPlaceholder: false,
		customTheme: null,
		friendCode: null,
		freeAgentPostId: null,
		stream: null,
		privateNote: null,
		stats: [],
	};
}
