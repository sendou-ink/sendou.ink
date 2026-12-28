import { describe, expect, test } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import { FriendCodePopover } from "./FriendCodePopover";

const renderFor = (friendCode: string | undefined) =>
	render(() => <FriendCodePopover />, {
		user: { id: 1, friendCode } as LoggedInUser,
	});

describe("FriendCodePopover", () => {
	test("offers the input to a user without a friend code", async () => {
		const screen = await renderFor(undefined);

		await screen.getByRole("button", { name: "Set friend code" }).click();

		await expect.element(screen.getByRole("textbox")).toBeVisible();
	});

	test("shows the friend code of a user who has one, without the input", async () => {
		const screen = await renderFor("1234-5678-9012");

		await screen.getByRole("button", { name: "SW-1234-5678-9012" }).click();

		await expect
			.element(screen.getByRole("dialog").getByText("SW-1234-5678-9012"))
			.toBeVisible();
		await expect.element(screen.getByRole("textbox")).not.toBeInTheDocument();
	});
});
