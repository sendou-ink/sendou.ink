import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type { UserCardData } from "~/features/user-card/user-card-types";
import { FriendMenu } from "./FriendMenu";

vi.mock("~/features/auth/core/user", () => ({
	useUser: () => ({ id: 1, username: "Sendou", roles: [] }),
}));

const FRIEND = { id: 2, username: "Alice" };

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
	const router = createMemoryRouter(
		[
			{
				path: "/",
				element: (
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
			},
			{
				path: "/user-card/:id",
				loader: () => {
					onUserCardLoad?.();
					return { card: userCardData() };
				},
			},
			{
				path: "/user-card/:id/friendship",
				loader: () => ({
					isFriend: true,
					sentFriendRequest: false,
					incomingFriendRequestId: null,
					mutualFriends: [],
				}),
			},
		],
		{ initialEntries: ["/"] },
	);

	return render(<RouterProvider router={router} />);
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
