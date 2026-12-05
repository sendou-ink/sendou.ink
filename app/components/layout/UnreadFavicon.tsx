import * as React from "react";
import { useChatContext } from "~/features/chat/ChatProvider";
import { useNotificationsData } from "~/features/notifications/NotificationsProvider";

const MAX_SHOWN_COUNT = 9;
const CANVAS_SIZE = 64;
const BADGE_HEIGHT = 40;
const BADGE_COLOR = "#e5484d";
const BADGE_TEXT_COLOR = "#ffffff";

/**
 * The page's `<link rel="icon">` (hoisted into `<head>` by React), with the user's unread chat
 * messages and unseen notifications drawn as a badge over `baseHref`: 1-9, then "9+".
 */
export function UnreadFavicon({ baseHref }: { baseHref: string }) {
	const chatContext = useChatContext();
	const { notifications } = useNotificationsData();

	const unseenNotificationCount =
		notifications?.filter((notification) => !notification.seen).length ?? 0;
	const badgeText = faviconBadgeText(
		(chatContext?.totalUnreadCount ?? 0) + unseenNotificationCount,
	);

	const badgedHref = useBadgedFaviconHref(baseHref, badgeText);

	return <link rel="icon" href={badgedHref ?? baseHref} />;
}

/** @internal */
export function faviconBadgeText(count: number) {
	if (count <= 0) return null;
	if (count > MAX_SHOWN_COUNT) return `${MAX_SHOWN_COUNT}+`;

	return String(count);
}

function useBadgedFaviconHref(baseHref: string, badgeText: string | null) {
	const [badged, setBadged] = React.useState<{
		baseHref: string;
		href: string;
	} | null>(null);

	React.useEffect(() => {
		if (!badgeText) return;

		let cancelled = false;
		drawBadgedFavicon(baseHref, badgeText)
			.then((href) => {
				if (!cancelled) setBadged({ baseHref, href });
			})
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	}, [baseHref, badgeText]);

	if (!badgeText || badged?.baseHref !== baseHref) return null;

	// the previous count's badge stays until the new one is drawn
	return badged.href;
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
