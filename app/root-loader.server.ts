import * as SiteLogoSeason from "~/components/SiteLogoSeason";
import { getUser } from "~/features/auth/core/user.server";
import { resolveRoomList } from "~/features/chat/chat-room-list.server";
import { resolveLayoutData } from "~/features/layout/core/layout.server";
import { getSidenavSession } from "~/features/layout/core/sidenav-session.server";
import { getThemeSession } from "~/features/theme/core/theme-session.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import { getGameLanguage, getLocale } from "~/modules/i18n/i18next.server";
import * as LanguageDetection from "~/modules/i18n/LanguageDetection";
import { localePreloadUrls } from "~/modules/i18n/locale-preload.server";
import { isSupporter } from "~/modules/permissions/utils";
import type { LoaderFunctionArgs } from "~/utils/http";
import type { SerializeFrom } from "~/utils/remix";

type DevFaviconColors = { fill: string; stroke: string };

// tints the favicon per local dev instance so the browser tabs of parallel
// worktrees are told apart, matching each one's VS Code (Peacock) colors
const DEV_FAVICON_COLORS: Record<string, DevFaviconColors | undefined> = {
	yellow: { fill: "#eae4c8", stroke: "#dcd2a3" },
	pink: { fill: "#eac8dd", stroke: "#dca3c6" },
	cyan: { fill: "#c8e3ea", stroke: "#a3d0dc" },
};

export type RootLoaderData = SerializeFrom<typeof loader>;
export type LoggedInUser = NonNullable<RootLoaderData["user"]>;

export const loader = async ({ request }: LoaderFunctionArgs) => {
	const user = getUser();
	const locale = getLocale();
	const gameLanguage = getGameLanguage();
	const themeSession = await getThemeSession(request);
	const sidenavSession = await getSidenavSession(request);

	const layoutData = await resolveLayoutData(user);

	return {
		locale,
		gameLanguage,
		chatRoomList: user ? await resolveRoomList(user) : [],
		i18nPreloadUrls: localePreloadUrls({ locale, gameLanguage }),
		theme: themeSession.getTheme(),
		intl: {
			timezone: getViewerTimezone(),
			acceptedLanguages: LanguageDetection.acceptedLanguages(
				request.headers.get("Accept-Language"),
			),
		},
		sidenavCollapsed: sidenavSession.getCollapsed(),
		logoSeason: SiteLogoSeason.at(new Date(), getViewerTimezone()),
		user: user
			? {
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
				}
			: undefined,
		customTheme: isSupporter(user) ? user?.customTheme : undefined,
		devFaviconColors: devFaviconColors(request),
		...layoutData,
	};
};

function devFaviconColors(request: Request) {
	if (process.env.NODE_ENV !== "development") return;

	const [subdomain] = new URL(request.url).hostname.split(".");

	return DEV_FAVICON_COLORS[subdomain];
}
