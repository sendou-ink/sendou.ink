import { createSignal } from "solid-js";
import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import type { OrganizationBannedUsers } from "../api/organization-queries";
import { BannedUsersList } from "./BannedPlayersList";

const BANNED_USER: OrganizationBannedUsers[number] = {
	id: 1,
	username: "Player",
	avatar: null,
	customUrl: null,
	privateNote: null,
	expiresAt: null,
	updatedAt: 1_700_000_000,
};

describe("BannedUsersList", () => {
	test.each([
		{ why: "a new expiry", change: { expiresAt: 1_800_000_000 } },
		{ why: "a new note", change: { privateNote: "Toxic" } },
		{ why: "nothing else changed", change: {} },
	])(
		"closes the ban dialog once a ban is saved again with $why",
		async ({ change }) => {
			const [bannedUsers, setBannedUsers] = createSignal([BANNED_USER]);
			const screen = await render(() => (
				<BannedUsersList organizationSlug="org" bannedUsers={bannedUsers()} />
			));
			await screen.getByRole("button", { name: "New ban" }).click();
			await expect.element(screen.getByRole("dialog")).toBeVisible();

			setBannedUsers([
				{ ...BANNED_USER, ...change, updatedAt: BANNED_USER.updatedAt + 60 },
			]);

			await expect.element(screen.getByRole("dialog")).not.toBeInTheDocument();
		},
	);
});
