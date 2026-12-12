import type * as React from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { PRESENCE_CHOICE_ROUTE } from "~/utils/urls";
import type { PresenceChoice } from "../presence-types";
import { OwnPresencePopover } from "./OwnPresencePopover";

const loggedInUser = vi.hoisted(() => ({
	current: null as {
		id: number;
		username: string;
		customUrl: string | null;
		discordId: string;
		avatar: string | null;
		roles: string[];
		presenceChoice: PresenceChoice;
		hasResults: boolean;
	} | null,
}));

vi.mock("~/features/auth/core/user", () => ({
	useUser: () => loggedInUser.current,
}));

afterEach(() => {
	loggedInUser.current = null;
	vi.restoreAllMocks();
});

describe("OwnPresencePopover", () => {
	test("marks the saved choice and shows it on the own dot", async () => {
		logIn({ presenceChoice: "FREE_TO_PLAY" });
		await renderPopover();

		await expect
			.element(page.getByRole("img", { name: "Free to play" }))
			.toBeVisible();
		await openPopover();

		await expect.element(choice("Free to play")).toBeChecked();
		await expect.element(choice("Online")).not.toBeChecked();
	});

	test("picking a choice saves it and shows it right away", async () => {
		logIn({ presenceChoice: "ONLINE" });
		const fetchSpy = vi
			.spyOn(window, "fetch")
			.mockResolvedValue(new Response(null, { status: 200 }));
		await renderPopover();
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
		logIn({ presenceChoice: "ONLINE" });
		vi.spyOn(window, "fetch").mockResolvedValue(
			new Response(null, { status: 500 }),
		);
		await renderPopover();
		await openPopover();

		await page.getByTestId("presence-choice-FREE_TO_PLAY").click();

		await expect.element(choice("Online")).toBeChecked();
	});

	test("links to the profile and its always shown pages, without Results or Admin for a user with neither", async () => {
		logIn({ hasResults: false, roles: [] });
		await renderPopover();
		await openPopover();

		await expect
			.element(page.getByRole("link", { name: "View profile" }))
			.toHaveAttribute("href", "/u/tester");
		expect(quickLinkNames()).toEqual(["Seasons", "Builds", "Videos", "Art"]);
	});

	test("adds Results for a user with results and Admin for staff", async () => {
		logIn({ hasResults: true, roles: ["STAFF"] });
		await renderPopover();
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

function logIn(overrides: Partial<NonNullable<typeof loggedInUser.current>>) {
	loggedInUser.current = {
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
}

async function renderPopover() {
	await render(withRouter(<OwnPresencePopover />));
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

function withRouter(element: React.ReactElement) {
	const router = createMemoryRouter([{ path: "*", element }], {
		initialEntries: ["/"],
	});
	return <RouterProvider router={router} />;
}
