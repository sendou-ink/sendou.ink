import type { Locator, Page } from "@playwright/test";
import { FriendRow } from "./side-nav";

type Panel = "menu" | "friends" | "tourneys" | "chat" | "you";

const TAB_NAMES: Record<Panel, string> = {
	menu: "Menu",
	friends: "Friends",
	tourneys: "Events",
	chat: "Chat",
	you: "You",
};

/**
 * The bottom tab bar and its panels, rendered in place of the side nav on mobile.
 *
 * The panels show the same rows as the side nav does, and its accessors find them
 * the same way — scoped to the panel that is open. Every panel is in the DOM,
 * closed, but only the menu's contents are there before it is first opened.
 */
export class MobileNav {
	private readonly page: Page;
	private readonly openPanelDialog: Locator;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		this.openPanelDialog = page.locator("[class*='panelDialog']:visible");
		this.locators = {
			menuPanel: page.getByRole("dialog", { name: "Menu", exact: true }),
			streamsHeading: page.locator("h3").filter({ hasText: "Streams" }),
			viewAllLink: page.getByRole("link", { name: "View all", exact: true }),
			manageLink: page.getByRole("link", { name: "Manage", exact: true }),
			youPanelUsername: page.locator("[class*='youPanelUsername']"),
			youPanelSettingsLink: this.openPanelDialog.getByRole("link", {
				name: "Settings",
			}),
			youPanelTeamLink: this.openPanelDialog.getByRole("link", {
				name: "My team",
			}),
			friendItems: this.openPanelDialog.locator("button[class*='listButton']"),
		};
	}

	tab(panel: Panel) {
		// scoped, the desktop top nav has a Menu button too
		return this.page
			.locator("[class*='tabBar']")
			.getByRole("button", { name: TAB_NAMES[panel] });
	}

	/** The count a tab is badged with, e.g. the chat's unread messages. */
	tabBadge(panel: Panel) {
		return this.tab(panel).locator("[class*='tabBadge']");
	}

	async openPanel(panel: Panel) {
		await this.tab(panel).click();
		await this.settleAnimations();
	}

	/** Switches to another panel while one is open; the tab bar stays usable under the panels. */
	async switchPanel(panel: Panel) {
		await this.tab(panel).click();
		await this.settleAnimations();
	}

	async closePanel() {
		await this.settleAnimations();
		await this.openPanelDialog
			.getByRole("button", { name: "Close", exact: true })
			.click();
	}

	/** With scripts off Playwright never sees a still sliding-in panel settle, so its animation is waited out instead. */
	private async settleAnimations() {
		await this.page.evaluate(() =>
			Promise.all(
				document
					.getAnimations()
					// a looping one (e.g. the Christmas logo's snowfall) never finishes
					.filter(
						(animation) =>
							animation.effect?.getComputedTiming().iterations !==
							Number.POSITIVE_INFINITY,
					)
					.map((animation) =>
						// a cancelled animation (its element gone, or another taking its place) is as settled as a finished one
						animation.finished.catch(() => {}),
					),
			),
		);
	}

	menuLink(name: string) {
		return this.locators.menuPanel.getByRole("link", { name });
	}

	friend(name: string) {
		return new FriendRow(this.page, this.openPanelDialog, name);
	}

	eventItem(name: string) {
		return this.openPanelDialog.getByRole("link", { name });
	}

	streamItem(name: string) {
		return this.eventItem(name);
	}
}
