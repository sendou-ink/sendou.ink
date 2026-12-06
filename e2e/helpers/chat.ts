import type { Page } from "@playwright/test";
import { CHAT_CUSTOM_IMAGES_API_URL } from "~/features/chat/chat-urls";
import { CHAT_ROOMS_DATA_ROUTE, chatRoomMessagesRoute } from "~/utils/urls";
import { expect } from "./playwright";

/** A first connect of the event stream slower than this counts as late, see `LATE_FIRST_CONNECT_MS` of `events-hooks.ts`. */
const LATE_FIRST_CONNECT_MS = 2_000;

/** The rooms the API lists for whoever the page is logged in as. */
export async function fetchChatRooms(page: Page) {
	const response = await page.request.get(CHAT_ROOMS_DATA_ROUTE);
	expect(response.ok()).toBe(true);

	const { rooms } = (await response.json()) as {
		rooms: Array<{ id: number; type: string }>;
	};

	return rooms;
}

/** Status of reading a room's history directly, where a denial has no UI of its own. */
export async function chatHistoryStatus(page: Page, roomId: number) {
	const response = await page.request.get(chatRoomMessagesRoute(roomId));

	return response.status();
}

/** Holds every chat message POST back for `ms`, the way a slow connection does. */
export async function slowMessageSends(page: Page, ms: number) {
	await page.route(`${CHAT_ROOMS_DATA_ROUTE}/*/messages`, async (route) => {
		if (route.request().method() !== "POST") return route.fallback();
		await new Promise((resolve) => setTimeout(resolve, ms));
		await route.continue();
	});
}

/**
 * Holds the page's event stream request back until released, so the page loads with nothing
 * listening behind it. Call before navigating. Releasing waits until the connect is a late one,
 * the kind the page catches up after: a quick first connect is taken as part of page load.
 */
export async function holdEventStream(page: Page) {
	const held = Promise.withResolvers<void>();
	await page.route(/\/sse$/, async (route) => {
		await held.promise;
		await route.fallback();
	});

	return {
		release: async () => {
			await page.waitForFunction(
				(lateMs) => performance.now() > lateMs,
				LATE_FIRST_CONNECT_MS,
			);
			held.resolve();
		},
	};
}

/** Ids of the custom stickers and emotes whoever the page is logged in as can send. */
export async function fetchOwnCustomImageIds(page: Page) {
	const response = await page.request.get(CHAT_CUSTOM_IMAGES_API_URL);
	expect(response.ok()).toBe(true);

	const { stickers, emotes } = (await response.json()) as {
		stickers: Array<{ id: number }>;
		emotes: Array<{ id: number }>;
	};

	return {
		stickerIds: stickers.map((sticker) => sticker.id),
		emoteIds: emotes.map((emote) => emote.id),
	};
}

/** Status of posting a message straight to the API, for contents the chat box would never send. */
export async function postChatMessageStatus(
	page: Page,
	{ roomId, contents }: { roomId: number; contents: string },
) {
	const response = await page.request.post(chatRoomMessagesRoute(roomId), {
		data: { publicId: "rawpost001", contents },
	});

	return response.status();
}
