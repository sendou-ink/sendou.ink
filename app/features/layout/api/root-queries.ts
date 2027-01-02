import { query } from "@solidjs/router";
import { getRequestEvent } from "@solidjs/web";
import * as SiteLogoSeason from "~/components/SiteLogoSeason";
import { getUser } from "~/features/auth/core/user.server";
import { resolveRoomList } from "~/features/chat/chat-room-list.server";
import { getThemeSession } from "~/features/theme/core/theme-session.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import type { GameLanguageCode, LanguageCode } from "~/modules/i18n/config";
import { languageSearchParams } from "~/modules/i18n/i18n-search-params";
import { getGameLanguage, getLocale } from "~/modules/i18n/i18next.server";
import * as LanguageDetection from "~/modules/i18n/LanguageDetection";
import { isSupporter } from "~/modules/permissions/utils";
import { logger } from "~/utils/logger";
import type { NoArgsQueryData } from "~/utils/types";
import { emptyLayoutData, resolveLayoutData } from "../core/layout.server";
import { getSidenavSession } from "../core/sidenav-session.server";

export type SitePreferences = Awaited<ReturnType<typeof readSitePreferences>>;
export type LayoutData = NoArgsQueryData<typeof layoutData>;
export type SidebarData = LayoutData["sidebar"];

type DevFaviconColors = { fill: string; stroke: string };

// tints the favicon per local dev instance so the browser tabs of parallel
// worktrees are told apart, matching each one's VS Code (Peacock) colors
const DEV_FAVICON_COLORS: Record<string, DevFaviconColors | undefined> = {
	yellow: { fill: "#eae4c8", stroke: "#dcd2a3" },
	pink: { fill: "#eac8dd", stroke: "#dca3c6" },
	cyan: { fill: "#c8e3ea", stroke: "#a3d0dc" },
};

const readViewer = async () => {
	"use server";

	const user = getUser();
	if (!user) return { user: null, customTheme: null };

	return {
		user: {
			username: user.username,
			id: user.id,
			customUrl: user.customUrl,
			avatar: user.avatar,
			inGameName: user.inGameName,
			friendCode: user.friendCode,
			preferences: user.preferences ?? {},
			languages: user.languages ?? [],
			plusTier: user.plusTier,
			roles: user.roles,
			createdAt: user.createdAt,
			team: user.team,
			presenceChoice: user.presenceChoice,
			hasResults: user.hasResults,
		},
		customTheme: isSupporter(user) ? user.customTheme : null,
	};
};

/** The logged in user, `null` when logged out, and their custom theme. */
export const viewer = query(readViewer, "viewer");

const readSitePreferences = async (_picked: {
	lng: LanguageCode | null;
	gameLng: GameLanguageCode | null;
}) => {
	"use server";

	const { request } = getRequestEvent()!;
	const themeSession = await getThemeSession(request);
	const sidenavSession = await getSidenavSession(request);

	return {
		locale: getLocale(),
		gameLanguage: getGameLanguage(),
		theme: themeSession.getTheme(),
		intl: {
			timezone: getViewerTimezone(),
			acceptedLanguages: LanguageDetection.acceptedLanguages(
				request.headers.get("Accept-Language"),
			),
		},
		sidenavCollapsed: sidenavSession.getCollapsed(),
		logoSeason: SiteLogoSeason.at(Temporal.Now.instant(), getViewerTimezone()),
		devFaviconColors: devFaviconColors(request) ?? null,
	};
};

/**
 * How the site is shown to the visitor, by their cookies and headers. The argument is the languages the page's search
 * params pick: it only has a pick read again, `i18nMiddleware` takes it from the page's URL.
 */
export const sitePreferences = query(readSitePreferences, "sitePreferences");

const readLayoutData = async () => {
	"use server";

	const user = getUser();

	try {
		return await resolveLayoutData(user);
	} catch (error) {
		logger.error("Resolving the layout data failed:", error);

		return emptyLayoutData(user);
	}
};

/**
 * The sidebar and global status the page starts with, kept fresh by `LayoutDataProvider` from there. Like the chat rooms
 * it is empty when reading it fails: the error page would replace the whole layout, the page included.
 */
export const layoutData = query(readLayoutData, "layoutData");

const readChatRoomList = async () => {
	"use server";

	const user = getUser();

	try {
		return user ? await resolveRoomList(user) : [];
	} catch (error) {
		logger.error("Resolving the chat room list failed:", error);

		return [];
	}
};

/** The viewer's chat rooms the page starts with, kept fresh by the chat client from there. */
export const chatRoomList = query(readChatRoomList, "chatRoomList");

/**
 * The server functions of these queries and the key each is cached under. Every page reads them, so a banned user may
 * call them on the pages still open to them.
 */
export const ROOT_QUERY_FUNCTIONS: Array<{
	/** The bare function, which has the id a call is matched by, and not the `query` caching it. */
	read: ((...args: never[]) => Promise<unknown>) & { key?: never };
	key: string;
}> = [
	{ read: readViewer, key: viewer.key },
	{ read: readSitePreferences, key: sitePreferences.key },
	{ read: readLayoutData, key: layoutData.key },
	{ read: readChatRoomList, key: chatRoomList.key },
];

/** Calls every root query for the page at `location`, for a mutation naming their keys to refresh them in its response. */
export function preloadRootQueries({
	location,
}: {
	location: { search: string };
}) {
	void viewer();
	void sitePreferences(
		languageSearchParams.parse(new URLSearchParams(location.search)),
	);
	void layoutData();
	void chatRoomList();
}

function devFaviconColors(request: Request) {
	if (process.env.NODE_ENV !== "development") return;

	const [subdomain] = new URL(request.url).hostname.split(".");

	return DEV_FAVICON_COLORS[subdomain];
}
