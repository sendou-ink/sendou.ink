import type { Page } from "@playwright/test";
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

/** Ids of the custom stickers and emotes sent in the room so far, read from its history as the page's user. */
export async function fetchSentCustomImageIds(page: Page, roomId: number) {
	const response = await page.request.get(chatRoomMessagesRoute(roomId));
	expect(response.ok()).toBe(true);

	const { messages } = (await response.json()) as {
		messages: Array<{ contents: string | null }>;
	};
	const idsOf = (kind: "sticker" | "emote") =>
		messages.flatMap((message) =>
			[
				...(message.contents ?? "").matchAll(
					new RegExp(`<${kind}-(\\d+)>`, "g"),
				),
			].map((match) => Number(match[1])),
		);

	return { stickerIds: idsOf("sticker"), emoteIds: idsOf("emote") };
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
