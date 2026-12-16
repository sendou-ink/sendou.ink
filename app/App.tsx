/**
 * The app: the router and its root layout. The root layout
 * renders the whole document (`<html>`, head and body) inside the router so the head and the html
 * element can follow the matched routes (meta tags, `bare` routes, custom themes).
 */
import {
	createRouter,
	intentPreload,
	useIsRouting,
	useLocation,
	useNavigate,
} from "@solidjs/router";
import { HydrationScript, type JSX } from "@solidjs/web";
import NProgress from "nprogress";
import { isDeepEqual } from "remeda";
import {
	createEffect,
	createMemo,
	Errored,
	Loading,
	latest,
	lazy,
	onSettled,
	Show,
} from "solid-js";
import { Config } from "~/config";
import type { CustomTheme } from "~/db/tables-json";
import { usePageViewReporting } from "~/features/analytics/usePageViewReporting";
import {
	isOnAirPath,
	isOverlayPath,
} from "~/features/broadcast/broadcast-urls";
import { BroadcastOnAirGuard } from "~/features/broadcast/components/BroadcastOnAirGuard";
import { useDebounce } from "~/hooks/useDebounce";
import lexendLatinUrl from "~/styles/fonts/lexend-latin.woff2?url";
import type { SendouRouteHandle } from "~/utils/remix.server";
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
import { UserProvider } from "./features/auth/core/user";
import { ChatProvider } from "./features/chat/ChatProvider";
import { GlobalStatusProvider } from "./features/global-status/GlobalStatusProvider";
import { LayoutDataProvider } from "./features/layout/LayoutDataProvider";
import { NotificationsProvider } from "./features/notifications/NotificationsProvider";
import {
	isTheme,
	Theme,
	ThemeHead,
	ThemeProvider,
	useTheme,
} from "./features/theme/core/provider";
import { useRevalidateOnStaleTimezone } from "./features/timezone/timezone-hooks";
import { TranslationPreview } from "./features/translate/components/TranslationPreview";
import { UserCardsProvider } from "./features/user-card/UserCardsProvider";
import { VoiceCallHost } from "./features/voice/components/VoiceCallHost";
import { UnsavedChangesGuard } from "./form/UnsavedChangesGuard";
import { pendingFetchers } from "./glue/fetcher";
import {
	loaderDataView,
	RenderErrorBoundary,
	RouteErrorBoundary,
	RouteMatchesProvider,
	useErrorBoundary,
	useMatches,
} from "./glue/matches";
import { Meta } from "./glue/meta";
import "./glue/request-locals";
import { loadForPage } from "./glue/page-path";
import { useResourceRouteNavigation } from "./glue/resource-navigation";
import { rootInput, rootQuery } from "./glue/root-data";
import { ServerIntlProvider } from "./hooks/intl/ServerIntl";
import { useHydrated } from "./hooks/useHydrated";
import { pendingMutations } from "./hooks/useMutation";
import { useReloadOnStaleBuild } from "./hooks/useReloadOnNewDeploy";
import {
	ALWAYS_LOADED_NAMESPACES,
	DEFAULT_LANGUAGE,
} from "./modules/i18n/config";
import { useChangeLanguage } from "./modules/i18n/useChangeLanguage";
import { useTranslation } from "./modules/i18n/useTranslation";
import type { RootLoaderData } from "./root-loader.server";
import { resourcePatterns, routes } from "./routes";
import { IS_E2E_TEST_RUN } from "./utils/e2e";
import { metaTags } from "./utils/remix";
import {
	APP_ICON_URL,
	DEFAULT_OG_IMAGE,
	pwaSplashScreenImageUrl,
} from "./utils/urls";
import "~/styles/fonts.css";
import "~/styles/vars.css";
import "~/styles/normalize.css";
import "~/styles/common.css";
import "~/styles/scrollbar.css";
import "~/styles/utils.css";
import "~/styles/flags.css";
import "nprogress/nprogress.css";

const DevToolbar = import.meta.env.DEV
	? lazy(() => import("./features/dev-tools/components/DevToolbar"), {
			export: "DevToolbar",
		})
	: null;

const ROOT_HANDLE: SendouRouteHandle = {
	i18n: [...ALWAYS_LOADED_NAMESPACES],
};

// anchors the loading bar to the header (between the sidebars)
NProgress.configure({ parent: `#${NPROGRESS_ANCHOR_ID}` });

type DevFaviconColors = { fill: string; stroke: string };

export const Router = createRouter({
	routes,
	preloadLinks: intentPreload(),
});

export default function App() {
	return <Router>{(props) => <Root>{props.children}</Root>}</Router>;
}

function rootMeta(args: { location: { pathname: string } }) {
	return metaTags({
		title: "sendou.ink",
		ogTitle: "sendou.ink - Competitive Splatoon Hub",
		location: args.location as Parameters<typeof metaTags>[0]["location"],
		// no dimensions: a page setting its own image of another size through `useMetaTags` can't take them away
		image: { url: DEFAULT_OG_IMAGE },
		description:
			"Sendou.ink is the home of competitive Splatoon featuring daily tournaments and a seasonal ladder. Variety of tools and the largest collection of builds by top players allow you to level up your skill in Splatoon 3.",
	}) as Array<Record<string, unknown>>;
}

function Root(props: { children: JSX.Element }) {
	const location = useLocation();
	useResourceRouteNavigation(routes, resourcePatterns);
	// the page a read is made for: where the router is or is heading, a redirect's target included
	let pagePath = "";
	const input = createMemo(
		() => {
			pagePath = `${location.pathname}${location.search}`;
			return rootInput(location.search);
		},
		{ equals: isDeepEqual },
	);
	const rootDataValue = createMemo(() => {
		const value = input();

		return loadForPage(pagePath, () => rootQuery(value)) as Promise<
			Record<string, unknown>
		>;
	});
	const rootData = loaderDataView(rootDataValue) as unknown as RootLoaderData;

	return (
		<RouteMatchesProvider
			rootData={rootData as unknown as Record<string, unknown>}
			rootHandle={ROOT_HANDLE}
		>
			<RootDocument data={rootData}>{props.children}</RootDocument>
		</RouteMatchesProvider>
	);
}

/** The root layout, or the root error boundary without root data when a middleware threw before any loader ran. */
function RootDocument(props: { data: RootLoaderData; children: JSX.Element }) {
	const errorBoundary = useErrorBoundary();
	const hasRootData = () => errorBoundary()?.beforeLoaders !== true;
	// not inline: a ternary prop creates a memo on every read, under the reading owner, shifting hydration ids
	const specifiedTheme = () => {
		if (!hasRootData()) return Theme.DARK;

		return isTheme(props.data.theme) ? props.data.theme : null;
	};
	const data = () => (hasRootData() ? props.data : undefined);

	return (
		<ThemeProvider
			specifiedTheme={specifiedTheme()}
			themeSource={hasRootData() ? "user-preference" : "static"}
		>
			<Document data={data()}>
				<RootErrorBoundary>{props.children}</RootErrorBoundary>
			</Document>
		</ThemeProvider>
	);
}

/** The root error boundary: the error page in place of the routes when no route below has a boundary for a loader's error. */
function RootErrorBoundary(props: { children: JSX.Element }) {
	const errorBoundary = useErrorBoundary();
	const location = useLocation();
	const rootError = () => {
		const boundary = errorBoundary();

		return boundary?.id === "root" ? boundary : null;
	};

	// the root error page may render without the layout, which reloads otherwise
	useReloadOnStaleBuild(() => rootError() !== null);

	// drawn over footage, the error page would go on air (the on-air guard loads the page again)
	const component = () =>
		isOverlayPath(location.pathname) ? undefined : Catcher;

	return (
		<Show
			when={rootError()}
			fallback={
				<RenderErrorBoundary component={component()}>
					{props.children}
				</RenderErrorBoundary>
			}
		>
			{(boundary) => (
				<RouteErrorBoundary
					status={boundary().status}
					error={boundary().error}
					component={component()}
				/>
			)}
		</Show>
	);
}

function Document(props: { children: JSX.Element; data?: RootLoaderData }) {
	const theme = useTheme();
	const { i18n } = useTranslation();
	const location = useLocation();
	const locale = () => props.data?.locale ?? DEFAULT_LANGUAGE;
	const gameLanguage = () => props.data?.gameLanguage ?? DEFAULT_LANGUAGE;
	const customThemeStyle = useCustomThemeVars();
	const adsShown = useAdsShown(() => props.data?.user);
	const isBare = useIsBareRoute();

	useChangeLanguage({ locale, gameLanguage });
	useLoadingIndicator();
	useTriggerToasts();
	usePageViewReporting();
	useRevalidateOnStaleTimezone({
		isLoggedIn: () => Boolean(props.data?.user),
		serverTimezone: () => props.data?.intl.timezone,
	});

	const htmlStyle = (): JSX.CSSProperties | undefined => {
		const style = {
			...Object.fromEntries(customThemeStyle()),
			...(props.data?.user?.roles.includes("MINOR_SUPPORT")
				? { "--layout-fuse-bottom-height": "0px" }
				: {}),
		};

		return Object.keys(style).length > 0 ? style : undefined;
	};

	return (
		<Show
			when={!isBare()}
			fallback={
				<html
					lang={locale()}
					data-game-language={gameLanguage()}
					dir={i18n.dir()}
					style={{ "color-scheme": "light" }}
				>
					<head>
						<meta charset="utf-8" />
						<meta
							name="viewport"
							content="width=device-width, initial-scale=1"
						/>
						<Meta rootMeta={rootMeta} />
						<Fonts />
						<HydrationScript />
					</head>
					<body style={{ background: "transparent" }}>
						{isOnAirPath(location.pathname) ? <BroadcastOnAirGuard /> : null}
						{IS_E2E_TEST_RUN ? <HydrationTestIndicator /> : null}
						<UserProvider user={props.data?.user}>
							<ServerIntlProvider value={props.data?.intl}>
								{props.children}
							</ServerIntlProvider>
						</UserProvider>
					</body>
				</html>
			}
		>
			<html
				lang={locale()}
				data-game-language={gameLanguage()}
				dir={i18n.dir()}
				class={theme.htmlThemeClass()}
				style={htmlStyle()}
				data-fuse={adsShown() ? "true" : undefined}
			>
				<head>
					<meta charset="utf-8" />
					{Config.fuseEnabled &&
					// check for data so supporters don't see ads on error page
					props.data &&
					!props.data.user?.roles.includes("MINOR_SUPPORT") ? (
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
					<Meta rootMeta={rootMeta} />
					<ThemeHead />
					<link rel="manifest" href="/app.webmanifest" />
					<PWALinks />
					<Fonts />
					{/* where React hoisted `UnreadFavicon`'s link to */}
					<link rel="icon" href={faviconHref(props.data?.devFaviconColors)} />
					<HydrationScript />
				</head>
				<body>
					{IS_E2E_TEST_RUN ? <HydrationTestIndicator /> : null}
					<UserProvider user={props.data?.user}>
						<ServerIntlProvider value={props.data?.intl}>
							<SendouToastRegion />
							<UnsavedChangesGuard />
							<TranslationPreview />
							{DevToolbar ? <DevToolbarMount Toolbar={DevToolbar} /> : null}
							<MyFuse data={props.data} />
							<UserCardsProvider>
								<ChatProvider
									user={props.data?.user}
									roomList={props.data?.chatRoomList}
								>
									{props.data?.user ? <VoiceCallHost /> : null}
									<NotificationsProvider user={props.data?.user}>
										<UnreadFavicon
											baseHref={faviconHref(props.data?.devFaviconColors)}
										/>
										<LayoutDataProvider data={props.data}>
											<GlobalStatusProvider user={props.data?.user}>
												<Layout data={props.data}>{props.children}</Layout>
											</GlobalStatusProvider>
										</LayoutDataProvider>
									</NotificationsProvider>
								</ChatProvider>
							</UserCardsProvider>
						</ServerIntlProvider>
					</UserProvider>
				</body>
			</html>
		</Show>
	);
}

function useTriggerToasts() {
	const location = useLocation();
	const navigate = useNavigate();
	const scrollBeforeToast = useScrollBeforeToast();

	const toast = createMemo(
		() => {
			const searchParams = new URLSearchParams(location.search);
			return {
				error: searchParams.get("__error"),
				success: searchParams.get("__success"),
				rest: searchWithoutToastParams(searchParams),
			};
		},
		{ equals: isDeepEqual },
	);

	createEffect(toast, ({ error, success, rest }) => {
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

		if (scrollBeforeToast.pathname === window.location.pathname) {
			window.scrollTo(0, scrollBeforeToast.y);
		}

		navigate(`${window.location.pathname}${rest}${window.location.hash}`, {
			replace: true,
			scroll: false,
		});
	});
}

function searchWithoutToastParams(searchParams: URLSearchParams) {
	const rest = new URLSearchParams(searchParams);
	rest.delete("__error");
	rest.delete("__success");

	const asString = rest.toString();

	return asString ? `?${asString}` : "";
}

/** Latest scroll position and the page it was scrolled on, to undo the scroll reset of a toast's redirect. */
function useScrollBeforeToast() {
	const position = { pathname: "", y: 0 };

	onSettled(() => {
		const onScroll = () => {
			position.pathname = window.location.pathname;
			position.y = window.scrollY;
		};

		window.addEventListener("scroll", onScroll, { passive: true });

		return () => window.removeEventListener("scroll", onScroll);
	});

	return position;
}

function useLoadingIndicator() {
	const isRouting = useIsRouting();

	useDebounce(
		() => NavigationProgress.setLoading(isRouting()),
		150,
		() => isRouting(),
	);
}

function useCustomThemeVars() {
	const matches = useMatches();

	return createMemo(() => {
		const styles: Map<string, number> = new Map();

		for (const match of matches()) {
			const customTheme = (
				match.loaderData as { customTheme?: CustomTheme } | undefined
			)?.customTheme;
			if (!customTheme) continue;

			for (const [key, value] of Object.entries(customTheme)) {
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

		return styles;
	});
}

function useIsBareRoute() {
	const matches = useMatches();
	const location = useLocation();

	return () =>
		isOverlayPath(location.pathname) ||
		matches().some((match) => match.handle?.bare);
}

function DevToolbarMount(props: { Toolbar: () => JSX.Element }) {
	const isHydrated = useHydrated();

	return (
		<Show when={isHydrated()}>
			<Loading fallback={null}>
				<props.Toolbar />
			</Loading>
		</Show>
	);
}

function HydrationTestIndicator() {
	const isHydrated = useHydrated();
	const isRouting = useIsRouting();
	const location = useLocation();

	const busy = () =>
		[
			// the in-flight navigation's target, as React Router's `navigation.location`
			isRouting() ? `nav:loading:${latest(() => location.pathname)}` : null,
			pendingFetchers() > 0 ? `fetchers:${pendingFetchers()}` : null,
			pendingMutations() > 0 ? `mutations:${pendingMutations()}` : null,
		].filter(Boolean);

	return (
		<Show when={isHydrated()}>
			<div
				style={{ display: "none" }}
				data-testid="hydrated"
				data-router-idle={busy().length === 0 ? "true" : undefined}
				data-router-busy={busy().length === 0 ? undefined : busy().join(" | ")}
				data-location-search={location.search}
				data-location-pathname={location.pathname}
			/>
		</Show>
	);
}

function faviconHref(devColors?: DevFaviconColors) {
	if (!devColors) return "/favicon.ico";

	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect x="2" y="2" width="28" height="28" rx="8" fill="${devColors.fill}" stroke="${devColors.stroke}" stroke-width="4" /></svg>`;

	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function Fonts() {
	return (
		<link
			rel="preload"
			href={lexendLatinUrl}
			as="font"
			type="font/woff2"
			crossorigin="anonymous"
		/>
	);
}

const PWA_SPLASH_SCREENS: Array<[media: string, image: string]> = [
	[
		"screen and (device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)",
		"iPhone_14_Pro_Max_landscape.png",
	],
	[
		"screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)",
		"iPhone_14_Pro_landscape.png",
	],
	[
		"screen and (device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)",
		"iPhone_14_Plus__iPhone_13_Pro_Max__iPhone_12_Pro_Max_landscape.png",
	],
	[
		"screen and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)",
		"iPhone_14__iPhone_13_Pro__iPhone_13__iPhone_12_Pro__iPhone_12_landscape.png",
	],
	[
		"screen and (device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)",
		"iPhone_13_mini__iPhone_12_mini__iPhone_11_Pro__iPhone_XS__iPhone_X_landscape.png",
	],
	[
		"screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)",
		"iPhone_11_Pro_Max__iPhone_XS_Max_landscape.png",
	],
	[
		"screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"iPhone_11__iPhone_XR_landscape.png",
	],
	[
		"screen and (device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3) and (orientation: landscape)",
		"iPhone_8_Plus__iPhone_7_Plus__iPhone_6s_Plus__iPhone_6_Plus_landscape.png",
	],
	[
		"screen and (device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"iPhone_8__iPhone_7__iPhone_6s__iPhone_6__4.7__iPhone_SE_landscape.png",
	],
	[
		"screen and (device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"4__iPhone_SE__iPod_touch_5th_generation_and_later_landscape.png",
	],
	[
		"screen and (device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"12.9__iPad_Pro_landscape.png",
	],
	[
		"screen and (device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"11__iPad_Pro__10.5__iPad_Pro_landscape.png",
	],
	[
		"screen and (device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"10.9__iPad_Air_landscape.png",
	],
	[
		"screen and (device-width: 834px) and (device-height: 1112px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"10.5__iPad_Air_landscape.png",
	],
	[
		"screen and (device-width: 810px) and (device-height: 1080px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"10.2__iPad_landscape.png",
	],
	[
		"screen and (device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"9.7__iPad_Pro__7.9__iPad_mini__9.7__iPad_Air__9.7__iPad_landscape.png",
	],
	[
		"screen and (device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
		"8.3__iPad_Mini_landscape.png",
	],
	[
		"screen and (device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
		"iPhone_14_Pro_Max_portrait.png",
	],
	[
		"screen and (device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
		"iPhone_14_Pro_portrait.png",
	],
	[
		"screen and (device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
		"iPhone_14_Plus__iPhone_13_Pro_Max__iPhone_12_Pro_Max_portrait.png",
	],
	[
		"screen and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
		"iPhone_14__iPhone_13_Pro__iPhone_13__iPhone_12_Pro__iPhone_12_portrait.png",
	],
	[
		"screen and (device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
		"iPhone_13_mini__iPhone_12_mini__iPhone_11_Pro__iPhone_XS__iPhone_X_portrait.png",
	],
	[
		"screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
		"iPhone_11_Pro_Max__iPhone_XS_Max_portrait.png",
	],
	[
		"screen and (device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"iPhone_11__iPhone_XR_portrait.png",
	],
	[
		"screen and (device-width: 414px) and (device-height: 736px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)",
		"iPhone_8_Plus__iPhone_7_Plus__iPhone_6s_Plus__iPhone_6_Plus_portrait.png",
	],
	[
		"screen and (device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"iPhone_8__iPhone_7__iPhone_6s__iPhone_6__4.7__iPhone_SE_portrait.png",
	],
	[
		"screen and (device-width: 320px) and (device-height: 568px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"4__iPhone_SE__iPod_touch_5th_generation_and_later_portrait.png",
	],
	[
		"screen and (device-width: 1024px) and (device-height: 1366px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"12.9__iPad_Pro_portrait.png",
	],
	[
		"screen and (device-width: 834px) and (device-height: 1194px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"11__iPad_Pro__10.5__iPad_Pro_portrait.png",
	],
	[
		"screen and (device-width: 820px) and (device-height: 1180px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"10.9__iPad_Air_portrait.png",
	],
	[
		"screen and (device-width: 834px) and (device-height: 1112px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"10.5__iPad_Air_portrait.png",
	],
	[
		"screen and (device-width: 810px) and (device-height: 1080px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"10.2__iPad_portrait.png",
	],
	[
		"screen and (device-width: 768px) and (device-height: 1024px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"9.7__iPad_Pro__7.9__iPad_mini__9.7__iPad_Air__9.7__iPad_portrait.png",
	],
	[
		"screen and (device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
		"8.3__iPad_Mini_portrait.png",
	],
];

function PWALinks() {
	return (
		<>
			<link rel="apple-touch-icon" href={APP_ICON_URL} />
			{PWA_SPLASH_SCREENS.map(([media, image]) => (
				<link
					rel="apple-touch-startup-image"
					media={media}
					href={pwaSplashScreenImageUrl(image)}
				/>
			))}
		</>
	);
}

function MyFuse(props: { data: RootLoaderData | undefined }) {
	return (
		<Show
			when={props.data && !props.data.user?.roles.includes("MINOR_SUPPORT")}
		>
			<Errored fallback={null}>
				<FusePageInit />
				<SimulatedStickyFooterAd />
			</Errored>
		</Show>
	);
}
