import { createSignal, flush } from "solid-js";
import { expect, test } from "vitest";
import { render } from "~/utils/test-render";
import type { LoadedWidget } from "../core/widgets/types";
import { Widget } from "./Widget";

const FRIENDS_WIDGET = {
	id: "friends",
	slot: "side",
	hasSettings: false,
	data: Array.from({ length: 30 }, (_, index) => ({
		id: index + 1,
		username: `Friend ${index + 1}`,
		discordId: String(index + 1),
		customUrl: null,
	})),
} as unknown as LoadedWidget;

test("stays on the same page of its content when refetched unchanged", async () => {
	const [widget, setWidget] = createSignal(FRIENDS_WIDGET);
	const screen = await render(() => (
		<Widget
			widget={widget()}
			user={{ id: 1, customUrl: null }}
			gameBadgeNames={{}}
			isOwnPage
		/>
	));
	const firstFriend = screen.getByText("Friend 1", { exact: true });
	await expect.element(firstFriend).toBeVisible();

	await screen.getByRole("button", { name: "Next" }).click();
	await expect.element(firstFriend).not.toBeInTheDocument();

	setWidget(() => structuredClone(FRIENDS_WIDGET));
	flush();

	await expect.element(firstFriend).not.toBeInTheDocument();
});
