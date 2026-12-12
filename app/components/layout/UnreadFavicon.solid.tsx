// twin-of: UnreadFavicon.tsx@b70bd9be75f1
import { createEffect, createMemo } from "solid-js";
import { useChatContext } from "~/features/chat/ChatProvider";
import { useNotificationsData } from "~/features/notifications/NotificationsProvider";

const MAX_SHOWN_COUNT = 9;
const CANVAS_SIZE = 64;
const BADGE_HEIGHT = 40;
const BADGE_COLOR = "#e5484d";
const BADGE_TEXT_COLOR = "#ffffff";

/**
 * Draws the user's unread chat messages and unseen notifications as a badge over `baseHref` onto the
 * page's `<link rel="icon">`: 1-9, then "9+". Solid doesn't hoist a `<link>` into `<head>` as React
 * does, so the root renders the link (with `baseHref`) and this only swaps its `href` on the client.
 */
export function UnreadFavicon(props: { baseHref: string }) {
	const chatContext = useChatContext();
	const notificationsData = useNotificationsData();

	// memos: the link is only redrawn when what it shows changed, not on every
	// root revalidation or chat update
	const baseHref = createMemo(() => props.baseHref);
	const badgeText = createMemo(() => {
		const unseenNotificationCount =
			notificationsData
				.notifications()
				?.filter((notification) => !notification.seen).length ?? 0;

		return faviconBadgeText(
			(chatContext?.totalUnreadCount() ?? 0) + unseenNotificationCount,
		);
	});

	createEffect(
		() => ({ baseHref: baseHref(), badgeText: badgeText() }),
		(current) => {
			const link =
				document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
			if (!link) return;

			if (!current.badgeText) {
				link.href = current.baseHref;
				return;
			}

			// the previous count's badge stays until the new one is drawn
			let cancelled = false;
			drawBadgedFavicon(current.baseHref, current.badgeText)
				.then((href) => {
					if (!cancelled) link.href = href;
				})
				.catch(() => {});

			return () => {
				cancelled = true;
			};
		},
	);

	return null;
}

/** @internal */
export function faviconBadgeText(count: number) {
	if (count <= 0) return null;
	if (count > MAX_SHOWN_COUNT) return `${MAX_SHOWN_COUNT}+`;

	return String(count);
}

const loadedImages = new Map<string, Promise<HTMLImageElement>>();

async function drawBadgedFavicon(baseHref: string, badgeText: string) {
	const image = await loadImage(baseHref);

	const canvas = document.createElement("canvas");
	canvas.width = CANVAS_SIZE;
	canvas.height = CANVAS_SIZE;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("No 2d canvas context");

	context.imageSmoothingQuality = "high";
	context.drawImage(image, 0, 0, CANVAS_SIZE, CANVAS_SIZE);

	const badgeWidth = badgeText.length > 1 ? CANVAS_SIZE : BADGE_HEIGHT;
	context.fillStyle = BADGE_COLOR;
	context.beginPath();
	context.roundRect(
		CANVAS_SIZE - badgeWidth,
		0,
		badgeWidth,
		BADGE_HEIGHT,
		BADGE_HEIGHT / 2,
	);
	context.fill();

	context.fillStyle = BADGE_TEXT_COLOR;
	context.font = `bold ${badgeText.length > 1 ? 32 : 34}px sans-serif`;
	context.textAlign = "center";
	context.textBaseline = "middle";
	context.fillText(
		badgeText,
		CANVAS_SIZE - badgeWidth / 2,
		BADGE_HEIGHT / 2 + 2,
	);

	return canvas.toDataURL("image/png");
}

function loadImage(src: string) {
	const cached = loadedImages.get(src);
	if (cached) return cached;

	const loading = new Promise<HTMLImageElement>((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = reject;
		image.src = src;
	});
	loading.catch(() => loadedImages.delete(src));
	loadedImages.set(src, loading);

	return loading;
}
