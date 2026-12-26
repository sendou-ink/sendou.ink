import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { render } from "~/utils/test-render";
import { PRESENCE_CHOICE_ROUTE } from "~/utils/urls";
import type { PresenceChoice } from "../presence-types";
import { OwnPresencePopover } from "./OwnPresencePopover";

interface TestUser {
	id: number;
	username: string;
	customUrl: string | null;
	discordId: string;
	avatar: string | null;
	roles: string[];
	presenceChoice: PresenceChoice;
	hasResults: boolean;
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("OwnPresencePopover", () => {
	test("marks the saved choice and shows it on the own dot", async () => {
		await renderPopover({ presenceChoice: "FREE_TO_PLAY" });

		await expect
			.element(page.getByRole("img", { name: "Free to play" }))
			.toBeVisible();
		await openPopover();

		await expect.element(choice("Free to play")).toBeChecked();
		await expect.element(choice("Online")).not.toBeChecked();
	});

	test("picking a choice saves it and shows it right away", async () => {
		const fetchSpy = vi
			.spyOn(window, "fetch")
			.mockResolvedValue(new Response(null, { status: 200 }));
		await renderPopover({ presenceChoice: "ONLINE" });
		await openPopover();

		await page.getByTestId("presence-choice-FREE_TO_PLAY").click();

		await expect.element(choice("Free to play")).toBeChecked();
		expect(fetchSpy).toHaveBeenCalledWith(
			PRESENCE_CHOICE_ROUTE,
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({ choice: "FREE_TO_PLAY" }),
			}),
		);
		await expect
			.element(
				page
					.getByTestId("own-presence-button")
					.getByRole("img", { name: "Free to play" }),
			)
			.toBeVisible();
	});

	test("goes back to the previous choice when saving fails", async () => {
		vi.spyOn(window, "fetch").mockResolvedValue(
			new Response(null, { status: 500 }),
		);
		await renderPopover({ presenceChoice: "ONLINE" });
		await openPopover();

		await page.getByTestId("presence-choice-FREE_TO_PLAY").click();

		await expect.element(choice("Online")).toBeChecked();
	});

	test("links to the profile and its always shown pages, without Results or Admin for a user with neither", async () => {
		await renderPopover({ hasResults: false, roles: [] });
		await openPopover();

		await expect
			.element(page.getByRole("link", { name: "View profile" }))
			.toHaveAttribute("href", "/u/tester");
		expect(quickLinkNames()).toEqual(["Seasons", "Builds", "Videos", "Art"]);
	});

	test("adds Results for a user with results and Admin for staff", async () => {
		await renderPopover({ hasResults: true, roles: ["STAFF"] });
		await openPopover();

		await expect
			.element(page.getByRole("link", { name: "Results" }))
			.toHaveAttribute("href", "/u/tester/results");
		expect(quickLinkNames()).toEqual([
			"Seasons",
			"Results",
			"Builds",
			"Videos",
			"Art",
			"Admin",
		]);
	});
});

function testUser(overrides: Partial<TestUser>) {
	const user: TestUser = {
		id: 1,
		username: "Tester",
		customUrl: "tester",
		discordId: "1",
		avatar: null,
		roles: [],
		presenceChoice: "ONLINE",
		hasResults: false,
		...overrides,
	};

	return user as unknown as LoggedInUser;
}

async function renderPopover(overrides: Partial<TestUser>) {
	await render(() => <OwnPresencePopover />, { user: testUser(overrides) });
}

async function openPopover() {
	await page.getByTestId("own-presence-button").click();
	await expect.element(page.getByRole("radiogroup")).toBeVisible();
}

function choice(label: string) {
	return page.getByRole("radio", { name: label });
}

function quickLinkNames() {
	return page
		.getByRole("navigation", { name: "Your pages" })
		.getByRole("link")
		.elements()
		.map((link) => link.getAttribute("aria-label"));
}
