import { query } from "@solidjs/router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import type { LoggedInUser } from "~/features/auth/core/user";
import { renderRoutes } from "~/utils/test-render";
import * as queries from "../api/settings-queries";
import SettingsPage from "./settings";

const ownChatImages = vi.hoisted(() =>
	vi.fn(async () => ({
		stickers: [{ id: 1, name: "Booyah wow", fileName: "sticker.png" }],
		emotes: [],
	})),
);

vi.mock("../api/settings-queries", () => ({
	matchProfile: query(async () => null, "matchProfile"),
	ownChatImages: query(ownChatImages, "ownChatImages"),
	translationProgress: query(async () => [], "translationProgress"),
}));

vi.mock("~/features/user-page/api/user-page-queries", () => ({
	userProfileForm: query(async () => null, "userProfileForm"),
	widgetsForm: query(async () => null, "widgetsForm"),
}));
vi.mock("~/features/user-card/api/user-card-edit-queries", () => ({
	userCardEditForm: query(async () => null, "userCardEditForm"),
}));

const SUPPORTER = {
	id: 1,
	roles: ["SUPPORTER"],
	preferences: {},
} as unknown as LoggedInUser;

/** How long the router keeps a preloaded query nothing reads, and then some. */
const PAST_PRELOAD_TIMEOUT_MS = 6_000;

describe("SettingsPage", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	test("a tab first opened long after the page loaded has its data ready", async () => {
		await page.viewport(1280, 800);
		await renderRoutes(
			[
				{
					path: "/*rest",
					// wide enough for the tab list
					component: () => (
						<div style={{ width: "1200px" }}>
							<SettingsPage />
						</div>
					),
					preload: () => void queries.ownChatImages(),
				},
			],
			{ path: "/settings?tab=sounds", user: SUPPORTER },
		);
		await expect
			.element(page.getByRole("tab", { name: "Sounds" }))
			.toHaveAttribute("aria-selected", "true");

		vi.useFakeTimers({
			toFake: ["Date"],
			now: Temporal.Now.instant().epochMilliseconds + PAST_PRELOAD_TIMEOUT_MS,
		});
		(page.getByRole("tab", { name: "Chat" }).element() as HTMLElement).click();

		await expect.element(page.getByText("Booyah wow")).toBeInTheDocument();
		expect(ownChatImages).toHaveBeenCalledTimes(1);
	});
});
