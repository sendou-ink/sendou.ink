import { flush, Loading } from "solid-js";
import { expect, test, vi } from "vitest";
import { render } from "~/utils/test-render";
import type { BadgeData } from "../api/badge-queries";
import BadgeDetailsPage from "./badges.$id";

const mocks = vi.hoisted(() => ({
	badge: (): unknown => null,
	refetch: () => {},
}));

vi.mock("../api/badge-queries", async () => {
	const { createSignal } = await import("solid-js");
	const [refetches, setRefetches] = createSignal(0);
	mocks.refetch = () => setRefetches((count) => count + 1);

	return {
		badgeDetails: () => {
			refetches();
			return mocks.badge();
		},
	};
});

const user = (id: number) => ({
	id,
	username: `User ${id}`,
	discordId: String(id),
	discordAvatar: null,
	customUrl: null,
});

const badge = () =>
	({
		id: 1,
		displayName: "Test Badge",
		code: "test",
		hue: null,
		author: null,
		managers: [
			{ ...user(1), userId: 1 },
			{ ...user(2), userId: 2 },
		],
		owners: [
			{ id: 3, username: "User 3", count: 2 },
			{ id: 4, username: "User 4", count: 1 },
		],
		permissions: { MANAGE: [1, 2] },
	}) as unknown as BadgeData;

test("keeps the owners and managers when the badge is refetched", async () => {
	mocks.badge = badge;
	const pageProps = {
		params: { id: "1" },
	} as unknown as Parameters<typeof BadgeDetailsPage>[0];
	const screen = await render(() => (
		<Loading>
			<BadgeDetailsPage {...pageProps} />
		</Loading>
	));
	await expect.element(screen.getByText("User 3")).toBeVisible();
	const people = peopleElements(screen.container);
	expect(people).toHaveLength(4);

	mocks.refetch();
	flush();

	const peopleAfter = peopleElements(screen.container);
	expect(people.every((element, i) => element === peopleAfter[i])).toBe(true);
});

function peopleElements(container: HTMLElement) {
	return [...container.querySelectorAll("li, a")];
}
