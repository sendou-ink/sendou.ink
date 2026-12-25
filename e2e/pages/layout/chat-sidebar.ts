import type { Locator, Page } from "@playwright/test";
import { UserCard } from "../user/user-card";

/**
 * The chat sidebar and the chats open inside it. The same component renders in the desktop
 * rail, the tablet modal or the mobile panel, never more than one at a time, so the accessors
 * find their elements wherever the viewport put them instead of scoping to a container.
 */
export class ChatSidebar {
	readonly locators;

	constructor(page: Page) {
		this.locators = {
			/** Only rendered while the chat is closed in the desktop layout. */
			toggleButton: page.locator('[data-testid="chat-toggle-button"]:visible'),
			toggleUnreadBadge: page.locator("[class*='chatUnreadBadge']:visible"),
			/** The tablet layout's chat, which is a modal rather than a rail. */
			modal: page.getByRole("dialog", { name: "Chat" }),
			closeButton: page.locator("button[class*='closeButton']:visible"),
			// the badge inside it is a span, the back control itself a button
			backButton: page.locator("button[class*='backButton']:visible"),
			roomRows: page.locator("[class*='roomItem']:visible"),
			emptyState: page.locator("[class*='emptyState']:visible"),
			inactiveToggle: page.locator("[class*='inactiveToggle']:visible"),
			headerSubtitle: page.locator("[class*='chatHeaderSubtitle']:visible"),
			headerLink: page.locator("a[class*='chatHeaderLink']:visible"),
			/** Every chat open: one on its own, or one per panel of the split view. */
			openChats: page.locator("[class*='chatContainer']:visible"),
			/** Every panel of the split view, the ones behind an unselected tab included. */
			splitPanels: page.locator(
				"[class*='splitView']:visible [role='tabpanel']",
			),
			/** Only shown while the panels stack, which takes a tall enough split view. */
			splitPanelHeaders: page.locator("[class*='splitPanelHeader']:visible"),
			/** Only shown while the split view is too short to stack its panels. */
			roomTabs: page.locator("[class*='splitView']:visible").getByRole("tab"),
		};
	}

	async open() {
		await this.locators.toggleButton.click();
	}

	async close() {
		await this.locators.closeButton.click();
	}

	/** Leaves the open room (or split view) for the room list. */
	async backToRoomList() {
		await this.locators.backButton.click();
	}

	/** Follows the open room's header link to the page the room belongs to. */
	async followRoomLink() {
		await this.locators.headerLink.click();
	}

	/** Shows the split view's room behind the tab, e.g. "Group". */
	async selectRoomTab(label: string) {
		await this.locators.roomTabs.filter({ hasText: label }).click();
	}

	roomRow(title: string) {
		return this.locators.roomRows.filter({ hasText: title });
	}

	roomRowUnreadBadge(title: string) {
		return this.roomRow(title).locator("[class*='unreadBadge']");
	}

	async openRoom(title: string) {
		await this.roomRow(title).click();
	}

	/** One visible chat: the only one, the selected tab's, or the nth panel of a stacked split view (match chat first, group chat below). */
	chat(nth = 0) {
		return new ChatRoom(this.locators.openChats.nth(nth));
	}
}

/** The messages and composer of one open chat. */
class ChatRoom {
	private readonly root: Locator;
	readonly locators;

	constructor(root: Locator) {
		this.root = root;
		this.locators = {
			messages: root.getByTestId("chat-message-row"),
			/** Sent messages still waiting for the echo or the POST response. */
			pendingMessages: root.locator("[class*='messageContentsPending']"),
			composer: root.getByRole("combobox", { name: "Message" }),
			sendButton: root.getByTestId("chat-submit-button"),
			/** The stickers of the messages, or their placeholder once removed. */
			stickers: root.getByTestId("chat-message-sticker"),
			/** Shown to an observer in place of the composer, in a room that is not theirs to post in. */
			readOnlyNote: root.getByText("Read-only", { exact: true }),
			/** Shown in place of the composer once the room has closed. */
			expiredNote: root.getByText("Room expired, now read-only"),
		};
	}

	message(text: string | RegExp) {
		return this.locators.messages.filter({ hasText: text });
	}

	/** Opens the user card of the message's author from their avatar. */
	openAuthorCard(text: string) {
		return UserCard.open(
			this.root.page(),
			this.message(text).getByRole("button").first(),
		);
	}

	/** The role badge (e.g. "TO") a non-participant author's message is marked with. */
	authorLabel(label: string) {
		return this.root.locator("[class*='avatarBadge']", { hasText: label });
	}

	async send(contents: string) {
		await this.locators.composer.fill(contents);
		await this.locators.composer.press("Enter");
	}

	/** A sticker shown in a message, by its name. */
	sticker(name: string) {
		return this.locators.stickers.getByAltText(name, { exact: true });
	}

	/** Sends a message of just the sticker, picked by name (one word, as a space ends the query) from the `+` suggestions. */
	async sendSticker(name: string) {
		await this.locators.composer.click();
		await this.locators.composer.pressSequentially(`+${name}`);
		await this.root.getByRole("option", { name, exact: true }).click();
		await this.locators.sendButton.click();
	}

	/** A custom or site emote shown in a message, by its shortcode. */
	emote(shortcode: string) {
		return this.locators.messages.getByAltText(`:${shortcode}:`, {
			exact: true,
		});
	}

	/** Sends `text` after an emote picked by its shortcode from the `:` suggestions. */
	async sendEmote(shortcode: string, text: string) {
		await this.locators.composer.click();
		await this.locators.composer.pressSequentially(`:${shortcode}`);
		await this.root
			.getByRole("option", { name: `:${shortcode}:`, exact: true })
			.click();
		await this.locators.composer.pressSequentially(text);
		await this.locators.sendButton.click();
	}
}
