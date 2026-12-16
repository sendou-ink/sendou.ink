import generalI18next from "i18next";
import NProgress from "nprogress";
import * as React from "react";
import { ErrorBoundary as ClientErrorBoundary } from "react-error-boundary";
import { useTranslation } from "react-i18next";
import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import {
	Links,
	Meta,
	Outlet,
	Scripts,
	ScrollRestoration,
	type ShouldRevalidateFunction,
	UNSAFE_FrameworkContext,
	useFetchers,
	useLoaderData,
	useLocation,
	useMatches,
	useNavigate,
	useNavigation,
	useRevalidator,
	useRouteLoaderData,
	useSearchParams,
} from "react-router";
import { Config } from "~/config";
import type { CustomTheme } from "~/db/tables-json";
import { pageViewMiddleware } from "~/features/analytics/page-view-middleware.server";
import { usePageViewReporting } from "~/features/analytics/usePageViewReporting";
import {
	isOnAirPath,
	isOverlayPath,
} from "~/features/broadcast/broadcast-urls";
import { BroadcastOnAirGuard } from "~/features/broadcast/components/BroadcastOnAirGuard";
import { devToolsServerHooks } from "~/features/dev-tools/dev-tools-server-hooks.server";
import { resolveLayoutData } from "~/features/layout/core/layout.server";
import { useDebounce } from "~/hooks/useDebounce";
import { useIsomorphicLayoutEffect } from "~/hooks/useIsomorphicLayoutEffect";
import lexendLatinUrl from "~/styles/fonts/lexend-latin.woff2?url";
import type { SendouRouteHandle } from "~/utils/remix.server";
import type { Route } from "./+types/root";
import { Catcher } from "./components/Catcher";
import { SendouToastRegion, toastQueue } from "./components/elements/Toast";
import {
	FusePageInit,
	SimulatedStickyFooterAd,
	useAdsShown,
} from "./components/fuse/Fuse";
import { Layout, NPROGRESS_ANCHOR_ID } from "./components/layout";
import * as NavigationProgress from "./components/layout/navigation-progress";
import { UnreadFavicon } from "./components/layout/UnreadFavicon";
import * as SiteLogoSeason from "./components/SiteLogoSeason";
import { UserProvider } from "./features/auth/core/user";
import { getUser } from "./features/auth/core/user.server";
import { userMiddleware } from "./features/auth/core/user-middleware.server";
import { ChatProvider } from "./features/chat/ChatProvider";
import { resolveRoomList } from "./features/chat/chat-room-list.server";
import { isBroadcastRevalidation } from "./features/chat/revalidation-scope";
import { GlobalStatusProvider } from "./features/global-status/GlobalStatusProvider";
import { getSidenavSession } from "./features/layout/core/sidenav-session.server";
import { LayoutDataProvider } from "./features/layout/LayoutDataProvider";
import { NotificationsProvider } from "./features/notifications/NotificationsProvider";
import { sessionIdMiddleware } from "./features/session-id/session-id-middleware.server";
import {
	isTheme,
	Theme,
	ThemeHead,
	ThemeProvider,
	useTheme,
} from "./features/theme/core/provider";
import { getThemeSession } from "./features/theme/core/theme-session.server";
import { getViewerTimezone } from "./features/timezone/timezone-context.server";
import { useRevalidateOnStaleTimezone } from "./features/timezone/timezone-hooks";
import { timezoneMiddleware } from "./features/timezone/timezone-middleware.server";
import { TranslationPreview } from "./features/translate/components/TranslationPreview";
import { VoiceCallHost } from "./features/voice/components/VoiceCallHost";
import { UnsavedChangesGuard } from "./form/UnsavedChangesGuard";
import { ServerIntlProvider } from "./hooks/intl/ServerIntl";
import { useHydrated } from "./hooks/useHydrated";
import {
	ALWAYS_LOADED_NAMESPACES,
	DEFAULT_LANGUAGE,
} from "./modules/i18n/config";
import { languageSearchParams } from "./modules/i18n/i18n-search-params";
import {
	getGameLanguage,
	getLocale,
	i18nMiddleware,
} from "./modules/i18n/i18next.server";
import * as LanguageDetection from "./modules/i18n/LanguageDetection";
import { localePreloadUrls } from "./modules/i18n/locale-preload.server";
import { useChangeLanguage } from "./modules/i18n/useChangeLanguage";
import { isSupporter } from "./modules/permissions/utils";
import { redirectsMiddleware } from "./modules/redirects/redirects-middleware.server";
import { SearchParamsProvider } from "./modules/search-params/hooks";
import { IS_E2E_TEST_RUN } from "./utils/e2e";
import { allI18nNamespaces } from "./utils/i18n";
import { isRevalidation, metaTags, type SerializeFrom } from "./utils/remix";
import { requestContextMiddleware } from "./utils/request-context-middleware.server";
import { APP_ICON_URL, pwaSplashScreenImageUrl } from "./utils/urls";
import "~/styles/fonts.css";
import "~/styles/vars.css";
import "~/styles/normalize.css";
import "~/styles/common.css";
import "~/styles/scrollbar.css";
import "~/styles/utils.css";
import "~/styles/flags.css";
import "nprogress/nprogress.css";

const PRELOAD_TRANSLATION_TIMEOUT_MS = 3000;

export const middleware: Route.MiddlewareFunction[] = [
	...(devToolsServerHooks ? [devToolsServerHooks.middleware] : []),
	redirectsMiddleware,
	requestContextMiddleware,
	sessionIdMiddleware,
	userMiddleware,
	pageViewMiddleware,
	i18nMiddleware,
	timezoneMiddleware,
];

const DevToolbar = import.meta.env.DEV
	? React.lazy(() =>
			import("./features/dev-tools/components/DevToolbar").then((module) => ({
				default: module.DevToolbar,
			})),
		)
	: null;

// anchors the loading bar to the header (between the sidebars); at module scope so
// even the very first navigation's NProgress.start doesn't render over the sidebar
NProgress.configure({ parent: `#${NPROGRESS_ANCHOR_ID}` });

type DevFaviconColors = { fill: string; stroke: string };

// tints the favicon per local dev instance so the browser tabs of parallel
// worktrees are told apart, matching each one's VS Code (Peacock) colors
const DEV_FAVICON_COLORS: Record<string, DevFaviconColors | undefined> = {
	yellow: { fill: "#eae4c8", stroke: "#dcd2a3" },
	pink: { fill: "#eac8dd", stroke: "#dca3c6" },
	cyan: { fill: "#c8e3ea", stroke: "#a3d0dc" },
};

export const shouldRevalidate: ShouldRevalidateFunction = (args) => {
	if (isBroadcastRevalidation(args)) return false;
	if (isRevalidation(args)) return true;

	if (args.formData?.get("revalidateRoot") === "true") return true;

	const json = args.json as Record<string, unknown> | undefined;
	if (json?.revalidateRoot === true) return true;

	const { lng, gameLng } = languageSearchParams.parse(args.nextUrl);
	if (lng || gameLng) return true;

	return false;
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "sendou.ink",
		ogTitle: "sendou.ink - Competitive Splatoon Hub",
		location: args.location,
		description:
			"Sendou.ink is the home of competitive Splatoon featuring daily tournaments and a seasonal ladder. Variety of tools and the largest collection of builds by top players allow you to level up your skill in Splatoon 3.",
	});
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

export const handle: SendouRouteHandle = {
	i18n: [...ALWAYS_LOADED_NAMESPACES],
};

function Document({
	children,
	data: rootData,
}: {
	children: React.ReactNode;
	data?: RootLoaderData;
}) {
	const { htmlThemeClass } = useTheme();
	const { i18n } = useTranslation();
	const locale = rootData?.locale ?? DEFAULT_LANGUAGE;
	const gameLanguage = rootData?.gameLanguage ?? DEFAULT_LANGUAGE;
	const customThemeStyle = useCustomThemeVars();
	const adsShown = useAdsShown(rootData?.user);
	const isBare = useIsBareRoute();
	const location = useLocation();

	useChangeLanguage({ locale, gameLanguage });
	usePreloadTranslation();
	useLoadingIndicator();
	useTriggerToasts();
	usePageViewReporting();
	useRevalidateOnStaleTimezone({
		isLoggedIn: Boolean(rootData?.user),
		serverTimezone: rootData?.intl.timezone,
	});

	const preloadLinks = rootData?.i18nPreloadUrls?.map((url) => (
		<link
			key={url}
			rel="preload"
			as="fetch"
			crossOrigin="anonymous"
			href={url}
		/>
	));

	if (isBare) {
		return (
			<html
				lang={locale}
				data-game-language={gameLanguage}
				dir={i18n.dir()}
				// matches the dashboard preview's iframe so its background stays transparent, "normal" would follow the embedding page's theme
				style={{ colorScheme: "light" }}
				suppressHydrationWarning
			>
				<head>
					<meta charSet="utf-8" />
					<meta name="viewport" content="width=device-width, initial-scale=1" />
					<Meta />
					<Links />
					{preloadLinks}
					<Fonts />
				</head>
				<body style={{ background: "transparent" }}>
					{isOnAirPath(location.pathname) ? <BroadcastOnAirGuard /> : null}
					{IS_E2E_TEST_RUN ? <HydrationTestIndicator /> : null}
					<React.StrictMode>
						<UserProvider user={rootData?.user}>
							<ServerIntlProvider value={rootData?.intl}>
								<SearchParamsProvider>{children}</SearchParamsProvider>
							</ServerIntlProvider>
						</UserProvider>
					</React.StrictMode>
					<Scripts />
				</body>
			</html>
		);
	}

	const htmlStyle: Record<string, string | number> = {
		...Object.fromEntries(customThemeStyle),
		...(rootData?.user?.roles.includes("MINOR_SUPPORT")
			? { "--layout-fuse-bottom-height": "0px" }
			: {}),
	};

	return (
		<html
			lang={locale}
			data-game-language={gameLanguage}
			dir={i18n.dir()}
			className={htmlThemeClass}
			style={htmlStyle}
			data-fuse={adsShown ? "true" : undefined}
			suppressHydrationWarning
		>
			<head>
				<meta charSet="utf-8" />
				{Config.fuseEnabled &&
				// check for data so supporters don't see ads on error page
				rootData &&
				!rootData.user?.roles.includes("MINOR_SUPPORT") ? (
					<script
						async
						src="https://cdn.fuseplatform.net/publift/tags/2/4242/fuse.js"
					/>
				) : null}
				<meta
					name="viewport"
					content="initial-scale=1, viewport-fit=cover, user-scalable=no"
				/>
				<meta
					name="apple-mobile-web-app-status-bar-style"
					content="black-translucent"
				/>
				<meta name="apple-mobile-web-app-capable" content="yes" />
				<meta name="mobile-web-app-capable" content="yes" />
				<meta name="theme-color" content="#010115" />
				<Meta />
				<StylesheetPreloads />
				<Links />
				{preloadLinks}
				<ThemeHead />
				<link rel="manifest" href="/app.webmanifest" />
				<PWALinks />
				<Fonts />
			</head>
			<body>
				{IS_E2E_TEST_RUN ? <HydrationTestIndicator /> : null}
				<React.StrictMode>
					<UserProvider user={rootData?.user}>
						<ServerIntlProvider value={rootData?.intl}>
							<SearchParamsProvider>
								<SendouToastRegion />
								<UnsavedChangesGuard />
								<TranslationPreview />
								{DevToolbar ? <DevToolbarMount Toolbar={DevToolbar} /> : null}
								<MyFuse data={rootData} />
								<ChatProvider
									user={rootData?.user}
									roomList={rootData?.chatRoomList}
								>
									{rootData?.user ? <VoiceCallHost /> : null}
									<NotificationsProvider user={rootData?.user}>
										<UnreadFavicon
											baseHref={faviconHref(rootData?.devFaviconColors)}
										/>
										<LayoutDataProvider data={rootData}>
											<GlobalStatusProvider user={rootData?.user}>
												<Layout data={rootData}>{children}</Layout>
											</GlobalStatusProvider>
										</LayoutDataProvider>
									</NotificationsProvider>
								</ChatProvider>
							</SearchParamsProvider>
						</ServerIntlProvider>
					</UserProvider>
				</React.StrictMode>
				<ScrollRestoration />
				<Scripts />
			</body>
		</html>
	);
}

function useTriggerToasts() {
	// biome-ignore lint/plugin: app-wide toast params written by server redirects, belonging to no one feature
	const [searchParams] = useSearchParams();
	const navigate = useNavigate();
	const scrollBeforeToast = useScrollBeforeToast();

	const error = searchParams.get("__error");
	const success = searchParams.get("__success");
	const searchWithoutToastParams = searchParamsWithoutToastParams(searchParams);

	// layout effect: the restore has to land after <ScrollRestoration /> (a child) reset the scroll, before paint
	useIsomorphicLayoutEffect(() => {
		if (!error && !success) return;

		if (error) {
			toastQueue.add({
				message: error,
				variant: "error",
			});
		} else if (success) {
			toastQueue.add(
				{
					message: success,
					variant: "success",
				},
				{
					timeout: 5000,
				},
			);
		}

		if (scrollBeforeToast.current.pathname === window.location.pathname) {
			window.scrollTo(0, scrollBeforeToast.current.y);
		}

		navigate(
			{ search: searchWithoutToastParams },
			{
				replace: true,
				preventScrollReset: true,
				defaultShouldRevalidate: false,
			},
		);
	}, [error, success, searchWithoutToastParams, navigate, scrollBeforeToast]);
}

function searchParamsWithoutToastParams(searchParams: URLSearchParams) {
	const rest = new URLSearchParams(searchParams);
	rest.delete("__error");
	rest.delete("__success");

	const asString = rest.toString();

	return asString ? `?${asString}` : "";
}

/** Latest scroll position and the page it was scrolled on, to undo the scroll reset of a toast's redirect. */
function useScrollBeforeToast() {
	const ref = React.useRef({ pathname: "", y: 0 });

	React.useEffect(() => {
		const onScroll = () => {
			ref.current = { pathname: window.location.pathname, y: window.scrollY };
		};

		window.addEventListener("scroll", onScroll, { passive: true });

		return () => window.removeEventListener("scroll", onScroll);
	}, []);

	return ref;
}

function useLoadingIndicator() {
	const navigation = useNavigation();
	const fetchers = useFetchers();

	// submissions already show a pending state on their submit button
	const isSubmissionFollowUp =
		navigation.formMethod !== undefined ||
		fetchers.some(
			(fetcher) =>
				fetcher.state === "loading" && fetcher.formMethod !== undefined,
		);
	const isLoading = navigation.state === "loading" && !isSubmissionFollowUp;

	useDebounce(() => NavigationProgress.setLoading(isLoading), 150, [isLoading]);
}

function usePreloadTranslation() {
	React.useEffect(() => {
		const loadAll = () =>
			void generalI18next.loadNamespaces(allI18nNamespaces());

		if (typeof window.requestIdleCallback !== "function") {
			const timeoutId = window.setTimeout(
				loadAll,
				PRELOAD_TRANSLATION_TIMEOUT_MS,
			);
			return () => window.clearTimeout(timeoutId);
		}

		const idleId = window.requestIdleCallback(loadAll, {
			timeout: PRELOAD_TRANSLATION_TIMEOUT_MS,
		});
		return () => window.cancelIdleCallback(idleId);
	}, []);
}

function useCustomThemeVars() {
	const matches = useMatches();
	const styles: Map<string, number> = new Map();

	for (const match of matches) {
		const loaderData = match.loaderData as
			| { customTheme?: CustomTheme }
			| undefined;

		if (loaderData?.customTheme) {
			for (const [key, value] of Object.entries(loaderData.customTheme)) {
				// Skips size and border variables for themes that arent the user's own
				if (
					match.id !== "root" &&
					(key.includes("--_size") || key.includes("--_border"))
				)
					continue;
				if (value === null) continue;

				styles.set(key, value);
			}
		}
	}

	return styles;
}

function useIsBareRoute() {
	const matches = useMatches();
	const location = useLocation();

	return (
		isOverlayPath(location.pathname) ||
		matches.some(
			(match) => (match.handle as SendouRouteHandle | undefined)?.bare,
		)
	);
}

export default function App() {
	const rootData = useLoaderData<RootLoaderData>();

	return (
		<ThemeProvider
			specifiedTheme={isTheme(rootData.theme) ? rootData.theme : null}
			themeSource="user-preference"
		>
			<Document data={rootData}>
				<Outlet />
			</Document>
		</ThemeProvider>
	);
}

export function ErrorBoundary() {
	const rootData = useRouteLoaderData<RootLoaderData>("root");
	const location = useLocation();
	// drawn over footage, the error page would go on air (the on-air guard loads the page again)
	const content = isOverlayPath(location.pathname) ? null : <Catcher />;

	if (!rootData) {
		return (
			<ThemeProvider themeSource="static" specifiedTheme={Theme.DARK}>
				<Document>{content}</Document>
			</ThemeProvider>
		);
	}

	return (
		<ThemeProvider
			specifiedTheme={isTheme(rootData.theme) ? rootData.theme : null}
			themeSource="user-preference"
		>
			<Document data={rootData}>{content}</Document>
		</ThemeProvider>
	);
}

function DevToolbarMount({ Toolbar }: { Toolbar: React.ComponentType }) {
	const isHydrated = useHydrated();

	if (!isHydrated) return null;

	return (
		<React.Suspense fallback={null}>
			<Toolbar />
		</React.Suspense>
	);
}

function HydrationTestIndicator() {
	const isHydrated = useHydrated();
	const navigation = useNavigation();
	const revalidator = useRevalidator();
	const fetchers = useFetchers();
	const location = useLocation();

	if (!isHydrated) return null;

	const busy = [
		navigation.state !== "idle"
			? `nav:${navigation.state}:${navigation.location?.pathname}`
			: null,
		revalidator.state !== "idle" ? `revalidator:${revalidator.state}` : null,
		...fetchers
			.filter((fetcher) => fetcher.state !== "idle")
			.map(
				(fetcher) =>
					`fetcher[${fetcher.key}]:${fetcher.state}:${fetcher.formAction ?? "load"}`,
			),
	].filter(Boolean);

	const routerIdle = busy.length === 0;

	return (
		<div
			style={{ display: "none" }}
			data-testid="hydrated"
			data-router-idle={routerIdle ? "true" : undefined}
			data-router-busy={routerIdle ? undefined : busy.join(" | ")}
			// the rendered search trails the browser's by a commit: once the toast params are
			// gone from here the forms keyed on the location (see SendouForm) have remounted
			data-location-search={location.search}
			data-location-pathname={location.pathname}
		/>
	);
}

function devFaviconColors(request: Request) {
	if (process.env.NODE_ENV !== "development") return;

	const [subdomain] = new URL(request.url).hostname.split(".");

	return DEV_FAVICON_COLORS[subdomain];
}

function faviconHref(devColors?: DevFaviconColors) {
	if (!devColors) return "/favicon.ico";

	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect x="2" y="2" width="28" height="28" rx="8" fill="${devColors.fill}" stroke="${devColors.stroke}" stroke-width="4" /></svg>`;

	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * React's SSR hoists every `<link>` but a plain stylesheet above the stylesheets, so without these
 * the CSS is requested after the ~200 modulepreloads of `<Scripts />` and first paint waits for the JS.
 */
function StylesheetPreloads() {
	const frameworkContext = React.useContext(UNSAFE_FrameworkContext);
	const matches = useMatches();

	if (!frameworkContext) return null;

	const hrefs = new Set(
		matches.flatMap(
			(match) => frameworkContext.manifest.routes[match.id]?.css ?? [],
		),
	);

	return [...hrefs].map((href) => (
		<link key={href} rel="preload" as="style" href={href} />
	));
}

function Fonts() {
	return (
		<link
			rel="preload"
			href={lexendLatinUrl}
			as="font"
			type="font/woff2"
			crossOrigin="anonymous"
		/>
	);
}

function PWALinks() {
	return (
		<>
			<link rel="apple-touch-icon" href={APP_ICON_URL} />
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl("iPhone_14_Pro_Max_landscape.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl("iPhone_14_Pro_landscape.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"iPhone_14_Plus__iPhone_13_Pro_Max__iPhone_12_Pro_Max_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"iPhone_14__iPhone_13_Pro__iPhone_13__iPhone_12_Pro__iPhone_12_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"iPhone_13_mini__iPhone_12_mini__iPhone_11_Pro__iPhone_XS__iPhone_X_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"iPhone_11_Pro_Max__iPhone_XS_Max_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl("iPhone_11__iPhone_XR_landscape.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"iPhone_8_Plus__iPhone_7_Plus__iPhone_6s_Plus__iPhone_6_Plus_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"iPhone_8__iPhone_7__iPhone_6s__iPhone_6__4.7__iPhone_SE_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"4__iPhone_SE__iPod_touch_5th_generation_and_later_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl("12.9__iPad_Pro_landscape.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"11__iPad_Pro__10.5__iPad_Pro_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl("10.9__iPad_Air_landscape.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 834px) and (device-height: 1112px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl("10.5__iPad_Air_landscape.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 810px) and (device-height: 1080px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl("10.2__iPad_landscape.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl(
					"9.7__iPad_Pro__7.9__iPad_mini__9.7__iPad_Air__9.7__iPad_landscape.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)"
				href={pwaSplashScreenImageUrl("8.3__iPad_Mini_landscape.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl("iPhone_14_Pro_Max_portrait.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl("iPhone_14_Pro_portrait.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"iPhone_14_Plus__iPhone_13_Pro_Max__iPhone_12_Pro_Max_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"iPhone_14__iPhone_13_Pro__iPhone_13__iPhone_12_Pro__iPhone_12_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"iPhone_13_mini__iPhone_12_mini__iPhone_11_Pro__iPhone_XS__iPhone_X_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"iPhone_11_Pro_Max__iPhone_XS_Max_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl("iPhone_11__iPhone_XR_portrait.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"iPhone_8_Plus__iPhone_7_Plus__iPhone_6s_Plus__iPhone_6_Plus_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"iPhone_8__iPhone_7__iPhone_6s__iPhone_6__4.7__iPhone_SE_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"4__iPhone_SE__iPod_touch_5th_generation_and_later_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl("12.9__iPad_Pro_portrait.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"11__iPad_Pro__10.5__iPad_Pro_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl("10.9__iPad_Air_portrait.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 834px) and (device-height: 1112px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl("10.5__iPad_Air_portrait.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 810px) and (device-height: 1080px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl("10.2__iPad_portrait.png")}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl(
					"9.7__iPad_Pro__7.9__iPad_mini__9.7__iPad_Air__9.7__iPad_portrait.png",
				)}
			/>
			<link
				rel="apple-touch-startup-image"
				media="screen and (device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)"
				href={pwaSplashScreenImageUrl("8.3__iPad_Mini_portrait.png")}
			/>
		</>
	);
}

function MyFuse({ data: rootData }: { data: RootLoaderData | undefined }) {
	if (!rootData || rootData.user?.roles.includes("MINOR_SUPPORT")) {
		return null;
	}

	return (
		<ClientErrorBoundary fallback={null}>
			<FusePageInit />
			<SimulatedStickyFooterAd />
		</ClientErrorBoundary>
	);
}
