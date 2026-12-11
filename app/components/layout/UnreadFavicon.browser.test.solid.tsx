// twin-of: UnreadFavicon.browser.test.tsx@ca78ad1f815d
// twin-of: UnreadFavicon.browser.test.tsx@0
import { flush } from "solid-js";
import { afterEach, describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render.solid";
import { faviconBadgeText, UnreadFavicon } from "./UnreadFavicon";

const BASE_HREF = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#eae4c8" /></svg>',
)}`;

const unread = await vi.hoisted(async () => {
	const { createSignal } = await import("solid-js");
	const [chat, setChat] = createSignal(0);
	const [notificationsSeen, setNotificationsSeen] = createSignal<boolean[]>([]);
	return { chat, setChat, notificationsSeen, setNotificationsSeen };
});

vi.mock("~/features/chat/ChatProvider", () => ({
	useChatContext: () => ({ totalUnreadCount: () => unread.chat() }),
}));

vi.mock("~/features/notifications/NotificationsProvider", () => ({
	useNotificationsData: () => ({
		notifications: () =>
			unread.notificationsSeen().map((seen, id) => ({ id, seen })),
		refresh: () => {},
	}),
}));

afterEach(() => {
	unread.setChat(0);
	unread.setNotificationsSeen([]);
	flush();
});

describe("faviconBadgeText", () => {
	test.each([
		{ why: "nothing unread", count: 0, expected: null },
		{ why: "one", count: 1, expected: "1" },
		{ why: "the last shown as is", count: 9, expected: "9" },
		{ why: "more than nine", count: 10, expected: "9+" },
		{ why: "far more than nine", count: 250, expected: "9+" },
	])("$why", ({ count, expected }) => {
		expect(faviconBadgeText(count)).toBe(expected);
	});
});

describe("UnreadFavicon", () => {
	test("uses the plain icon when nothing is unread", async () => {
		unread.setNotificationsSeen([true, true]);
		flush();

		await render(() => <UnreadFavicon baseHref={BASE_HREF} />);

		expect(faviconHref()).toBe(BASE_HREF);
	});

	test("draws a badge when chat messages or notifications are unread, and drops it once read", async () => {
		unread.setChat(2);
		unread.setNotificationsSeen([false, true]);
		flush();

		await render(() => <UnreadFavicon baseHref={BASE_HREF} />);

		await vi.waitFor(() =>
			expect(faviconHref()).toMatch(/^data:image\/png;base64,/),
		);
		const badgedThree = faviconHref();

		unread.setChat(7);
		flush();
		await vi.waitFor(() => expect(faviconHref()).not.toBe(badgedThree));
		expect(faviconHref()).toMatch(/^data:image\/png;base64,/);

		unread.setChat(0);
		unread.setNotificationsSeen([true, true]);
		flush();

		expect(faviconHref()).toBe(BASE_HREF);
	});

	test("is placed in the document head", async () => {
		const screen = await render(() => <UnreadFavicon baseHref={BASE_HREF} />);

		expect(screen.container.querySelector("link")).toBeNull();
		expect(faviconHref()).toBe(BASE_HREF);
	});
});

/** The test runner has a favicon of its own, the last one is the one browsers use. */
function faviconHref() {
	return Array.from(document.head.querySelectorAll('link[rel="icon"]'))
		.at(-1)
		?.getAttribute("href");
}
