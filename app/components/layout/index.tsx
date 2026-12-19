import clsx from "clsx";
import {
	Calendar,
	ChevronRight,
	LogIn,
	PanelLeft,
	Settings,
	Tv,
	Users,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link, useFetcher, useLocation, useMatches } from "react-router";
import { useUser } from "~/features/auth/core/user";
import { ScheduleNudge } from "~/features/availability/components/ScheduleNudge";
import { useChatContext } from "~/features/chat/ChatProvider";
import { FriendMenu } from "~/features/friends/components/FriendMenu";
import * as FriendOrder from "~/features/friends/core/FriendOrder";
import { useLiveFriendOrder } from "~/features/friends/friends-hooks";
import { useGlobalStatus } from "~/features/global-status/GlobalStatusProvider";
import { useLayoutData } from "~/features/layout/LayoutDataProvider";
import { OwnPresencePopover } from "~/features/presence/components/OwnPresencePopover";
import { useRelativeDayFormat } from "~/hooks/intl/useRelativeDayFormat";
import { useClosePopoversOnNavigation } from "~/hooks/useClosePopoversOnNavigation";
import { MOBILE_LAYOUT_QUERY, useLayoutSize } from "~/hooks/useLayoutSize";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useScrollLock } from "~/hooks/useScrollLock";
import { useUnseenFriendRequests } from "~/hooks/useUnseenFriendRequests";
import { useVisualViewport } from "~/hooks/useVisualViewport";
import { useSearchParam } from "~/modules/search-params/hooks";
import type { RootLoaderData } from "~/root";
import { generateIdenticon } from "~/utils/identicon";
import type { Breadcrumb, SendouRouteHandle } from "~/utils/remix.server";
import {
	EVENTS_PAGE,
	FRIENDS_PAGE,
	navIconUrl,
	SETTINGS_PAGE,
	smallImageUrl,
	teamPage,
} from "~/utils/urls";
import { SendouButton, type SendouButtonProps } from "../elements/Button";
import { isOwnToggle } from "../elements/Popover";
import { Flipper } from "../Flipper";
import { FuseZone, useAdsShown } from "../fuse/Fuse";
import { Image } from "../Image";
import { ListLink } from "../ListItem";
import { MobileNav } from "../MobileNav";
import { NotificationDot } from "../NotificationDot";
import { SideNav, SideNavFooter, SideNavHeader } from "../SideNav";
import { StreamListItems } from "../StreamListItems";
import { HEADER_LOGO_SIZE, HEADER_MARK_HEIGHT } from "../site-logo-constants";
import { SITE_LOGO_GEOMETRY } from "../site-logo-geometry";
import { WaveLogo } from "../WaveLogo";
import { ChatSidebar } from "./ChatSidebar";
import { Footer } from "./Footer";
import styles from "./index.module.css";
import { LogInButtonContainer } from "./LogInButtonContainer";
import { authErrorSearchParams } from "./layout-search-params";
import { NotificationPopover, useNotifications } from "./NotificationPopover";
import { TopNavMenus } from "./TopNavMenus";
import { TopRightButtons } from "./TopRightButtons";

const SIDENAV_ACTION = "/sidenav";

// lazy loaded to stay out of the eager bundle
const AuthErrorDialog = React.lazy(() =>
	import("./AuthErrorDialog").then((module) => ({
		default: module.AuthErrorDialog,
	})),
);

/** Loading-bar track inside the header that NProgress mounts into; styled in common.css. */
export const NPROGRESS_ANCHOR_ID = "nprogress-anchor";

function useBreadcrumbData() {
	const { t } = useTranslation();
	const matches = useMatches();

	const breadcrumbs: Breadcrumb[] = [];

	for (const match of [...matches].reverse()) {
		const handle = match.handle as SendouRouteHandle | undefined;
		const resolved = handle?.breadcrumb?.({ match, t });
		if (resolved) {
			const items = Array.isArray(resolved) ? resolved : [resolved];
			breadcrumbs.push(...items);
		}
	}

	return {
		breadcrumbs,
		currentPageText: breadcrumbs.at(-1)?.text,
	};
}

function useSideNavCollapsed(initialCollapsed: boolean) {
	const [collapsed, setCollapsed] = React.useState(initialCollapsed);
	const fetcher = useFetcher();

	const setCollapsedAndPersist = (value: boolean) => {
		setCollapsed(value);
		fetcher.submit(
			{ collapsed: String(value) },
			{ method: "POST", action: SIDENAV_ACTION },
		);
	};

	return [collapsed, setCollapsedAndPersist] as const;
}

/** Hides the mobile header while scrolling down and brings it back on scrolling up; always `0` outside the mobile layout. */
function useNavOffset(headerRef: React.RefObject<HTMLElement | null>) {
	const [navOffset, setNavOffset] = React.useState(0);
	const lastScrollY = React.useRef(0);
	const isMobileLayout = useMediaQuery(MOBILE_LAYOUT_QUERY);

	const NAV_HEIGHT_FALLBACK = 55;
	const SCROLL_THRESHOLD_PX = 200;

	const scrollAccumulator = React.useRef(0);

	// stable so the effect revealing the nav on a status change can depend on it
	const revealNav = React.useCallback(() => {
		setNavOffset(0);
		scrollAccumulator.current = 0;
		lastScrollY.current = window.scrollY;
	}, []);

	React.useEffect(() => {
		if (!isMobileLayout) return;

		lastScrollY.current = window.scrollY;
		scrollAccumulator.current = 0;

		const handleScroll = () => {
			const navHeight = headerRef.current?.offsetHeight ?? NAV_HEIGHT_FALLBACK;
			const currentScrollY = window.scrollY;
			const scrollDelta = currentScrollY - lastScrollY.current;

			const directionChanged =
				(scrollDelta > 0 && scrollAccumulator.current < 0) ||
				(scrollDelta < 0 && scrollAccumulator.current > 0);

			if (directionChanged) {
				scrollAccumulator.current = 0;
			}

			scrollAccumulator.current += scrollDelta;

			if (Math.abs(scrollAccumulator.current) >= SCROLL_THRESHOLD_PX) {
				const overflow =
					scrollAccumulator.current > 0
						? scrollAccumulator.current - SCROLL_THRESHOLD_PX
						: scrollAccumulator.current + SCROLL_THRESHOLD_PX;

				setNavOffset((prevOffset) => {
					const newOffset = prevOffset - overflow;
					return Math.max(-navHeight, Math.min(0, newOffset));
				});

				scrollAccumulator.current =
					scrollAccumulator.current > 0
						? SCROLL_THRESHOLD_PX
						: -SCROLL_THRESHOLD_PX;
			}

			lastScrollY.current = currentScrollY;
		};

		window.addEventListener("scroll", handleScroll, { passive: true });

		return () => {
			window.removeEventListener("scroll", handleScroll);
			setNavOffset(0);
		};
	}, [headerRef, isMobileLayout]);

	return { navOffset, revealNav };
}

/**
 * Pops the scrolled-away mobile header back out when the global status
 * changes, so the change is seen the moment it happens.
 */
function useRevealNavOnStatusChange(revealNav: () => void) {
	const { status } = useGlobalStatus();
	const statusKey = status ? `${status.state}:${status.count ?? ""}` : null;
	const prevKeyRef = React.useRef(statusKey);

	React.useEffect(() => {
		if (prevKeyRef.current === statusKey) return;

		prevKeyRef.current = statusKey;
		revealNav();
	}, [statusKey, revealNav]);
}

export function Layout({
	children,
	data,
}: {
	children: React.ReactNode;
	data?: RootLoaderData;
}) {
	const [sideNavCollapsed, setSideNavCollapsed] = useSideNavCollapsed(
		data?.sidenavCollapsed ?? false,
	);
	const logoSeason = data?.logoSeason ?? null;
	const sideNavId = React.useId();
	const sideNavRef = React.useRef<HTMLElement>(null);
	const [sideNavDrawerOpen, setSideNavDrawerOpen] = React.useState(false);
	useClosePopoversOnNavigation(sideNavRef);
	useScrollLock(sideNavDrawerOpen);
	useVisualViewport();

	const { t } = useTranslation(["front", "common", "friends"]);
	const location = useLocation();
	const [authError] = useSearchParam(authErrorSearchParams, "authError");
	const headerRef = React.useRef<HTMLElement>(null);
	const { navOffset, revealNav } = useNavOffset(headerRef);
	useRevealNavOnStatusChange(revealNav);

	const user = useUser();
	const { sidebar: sidebarData } = useLayoutData();
	const events = sidebarData?.events ?? [];
	const friends = useLiveFriendOrder(
		sidebarData?.friends ?? [],
		FriendOrder.sidebar,
	);
	const unseenFriendRequests = useUnseenFriendRequests(
		sidebarData?.incomingFriendRequestIds ?? [],
	);
	const streams = sidebarData?.streams ?? [];
	const showScheduleNudge = sidebarData?.scheduleNudge ?? false;

	const isFrontPage = location.pathname === "/";

	const showLeaderboard =
		useAdsShown(data?.user) && !location.pathname.includes("plans");

	const sideNavFooterContent = (
		<SideNavFooter>
			<SideNavUserPanel />
		</SideNavFooter>
	);

	const sideNavChildren = (
		<>
			<SideNavHeader
				icon={<Calendar />}
				action={
					user ? (
						<Link
							to={EVENTS_PAGE}
							prefetch="intent"
							className={styles.viewAllLink}
						>
							{t("common:actions.viewAll")}
							<ChevronRight size={14} />
						</Link>
					) : null
				}
			>
				{t("front:sideNav.myCalendar")}
			</SideNavHeader>
			{showScheduleNudge ? <ScheduleNudge /> : null}
			{events.length > 0 ? (
				events.map((event) => (
					<ListLink
						key={`${event.type}-${event.id}`}
						to={event.url}
						imageUrl={event.logoUrl ?? undefined}
						user={event.user ?? undefined}
						subtitle={<EventStartTime startsAt={event.startsAt} />}
					>
						{event.scrimStatus === "booked"
							? t("front:sideNav.scrimVs", { opponent: event.name })
							: event.scrimStatus === "looking"
								? t("front:sideNav.lookingForScrim")
								: event.scrimStatus === "requestPending"
									? t("front:sideNav.scrimRequestPending")
									: event.name}
					</ListLink>
				))
			) : (
				<div className={styles.sideNavEmpty}>{t("front:sideNav.noEvents")}</div>
			)}

			<SideNavHeader
				icon={<Users />}
				action={
					user ? (
						<>
							{unseenFriendRequests > 0 ? (
								<span
									className={styles.friendRequestsBadge}
									role="status"
									aria-label={t("friends:unseenRequests", {
										count: unseenFriendRequests,
									})}
								>
									{unseenFriendRequests}
								</span>
							) : null}
							<Link
								to={FRIENDS_PAGE}
								prefetch="intent"
								className={styles.viewAllLink}
							>
								{t("common:actions.manage")}
								<ChevronRight size={14} />
							</Link>
						</>
					) : null
				}
			>
				{t("front:sideNav.friends")}
			</SideNavHeader>
			{friends.length > 0 ? (
				<div className={styles.sideNavFriends}>
					{friends.map((friend) => (
						<FriendMenu
							key={friend.id}
							{...friend}
							showPinBadge={friend.isPinned}
						/>
					))}
				</div>
			) : (
				<div className={styles.sideNavEmpty}>
					{user
						? t("front:sideNav.friends.noFriends")
						: t("front:sideNav.friends.notLoggedIn")}
				</div>
			)}

			<SideNavHeader icon={<Tv />}>{t("front:sideNav.streams")}</SideNavHeader>
			{streams.length === 0 ? (
				<div className={styles.sideNavEmpty}>
					{t("front:sideNav.noStreams")}
				</div>
			) : null}
			<StreamListItems
				streams={streams}
				isLoggedIn={Boolean(user)}
				savedTournamentIds={sidebarData?.savedTournamentIds}
			/>
		</>
	);

	return (
		<>
			<SideNav
				ref={sideNavRef}
				id={sideNavId}
				popover="auto"
				tabIndex={-1}
				onToggle={(event) => {
					if (!isOwnToggle(event)) return;
					const open = event.newState === "open";
					setSideNavDrawerOpen(open);
					if (open) event.currentTarget.focus();
				}}
				className={clsx(
					styles.sideNavDrawer,
					showLeaderboard && styles.sidebarFuseSpace,
				)}
				collapsed={sideNavCollapsed}
				footer={sideNavFooterContent}
				top={<SiteTitle logoSeason={logoSeason} />}
				topClassName={styles.sideNavDrawerTop}
				topAction={
					<SideNavCollapseForm
						collapsed={false}
						onToggle={() => setSideNavCollapsed(true)}
						unseenFriendRequests={unseenFriendRequests}
					/>
				}
				topCentered={isFrontPage}
			>
				{sideNavChildren}
			</SideNav>
			<MobileNav sidebarData={sidebarData} />
			<div className={styles.container}>
				<header
					ref={headerRef}
					className={styles.header}
					style={{
						transform: `translateY(${navOffset}px)`,
					}}
				>
					<Link
						to="/"
						prefetch="intent"
						className={clsx(
							styles.siteLogo,
							styles.headerLogo,
							!sideNavCollapsed && styles.headerLogoBesideSideNav,
						)}
						aria-label="sendou.ink"
					>
						<SiteLogoContent season={logoSeason} />
					</Link>
					<SideNavCollapseButton
						popoverTarget={sideNavId}
						className={styles.sideNavModalTrigger}
						showNotificationDotIfUnseen={!sideNavDrawerOpen}
						badgeCount={!sideNavDrawerOpen ? unseenFriendRequests : 0}
						testId="sidenav-modal-trigger"
					/>
					{sideNavCollapsed ? (
						<SideNavCollapseForm
							collapsed
							onToggle={() => setSideNavCollapsed(false)}
							unseenFriendRequests={unseenFriendRequests}
						/>
					) : null}
					<TopNavMenus
						memberships={[
							...(sidebarData?.teams ?? []),
							...(sidebarData?.organizations ?? []),
						]}
						hoverPreviewDisabled={sideNavDrawerOpen}
					/>
					<TopRightButtons
						showSupport={Boolean(
							data && !data?.user?.roles.includes("MINOR_SUPPORT"),
						)}
						isLoggedIn={Boolean(data?.user)}
					/>
					<div id={NPROGRESS_ANCHOR_ID} aria-hidden />
				</header>
				{showLeaderboard ? (
					<FuseZone
						id="fuse-header"
						fuseSlot="header"
						className="top-leaderboard"
					/>
				) : null}
				{children}
				<Footer />
			</div>
			<DesktopChatSidebar showLeaderboard={showLeaderboard} />
			{typeof authError === "string" ? (
				<React.Suspense>
					<AuthErrorDialog />
				</React.Suspense>
			) : null}
		</>
	);
}

type LogoSeason = RootLoaderData["logoSeason"] | null;

function SiteTitle({ logoSeason }: { logoSeason: LogoSeason }) {
	const location = useLocation();
	const { breadcrumbs, currentPageText } = useBreadcrumbData();

	const isFrontPage = location.pathname === "/";
	const hasBreadcrumbs = breadcrumbs.length > 0;

	return (
		<Flipper flipKey={isFrontPage} className={styles.siteTitle}>
			<Link
				to="/"
				prefetch="intent"
				className={styles.siteLogo}
				aria-label="sendou.ink"
				data-flip-id="site-logo"
			>
				<SiteLogoContent season={logoSeason} />
			</Link>

			{hasBreadcrumbs ? (
				<>
					{breadcrumbs.map((crumb) => {
						const isCurrentPage = location.pathname === crumb.href;

						return (
							<React.Fragment key={crumb.href}>
								<span className={styles.separator}>/</span>
								{isCurrentPage || crumb.type !== "IMAGE" ? (
									<PageIcon crumb={crumb} />
								) : (
									<Link
										to={crumb.href}
										prefetch="intent"
										className={styles.breadcrumbLink}
									>
										<PageIcon crumb={crumb} />
									</Link>
								)}
							</React.Fragment>
						);
					})}

					{currentPageText ? (
						<span className={clsx(styles.pageName, "truncate")}>
							{currentPageText}
						</span>
					) : null}
				</>
			) : null}
		</Flipper>
	);
}

function SiteLogoContent({ season }: { season: LogoSeason }) {
	return (
		<>
			<WaveLogo
				geometry={SITE_LOGO_GEOMETRY}
				size={HEADER_LOGO_SIZE}
				heightWithoutTile={HEADER_MARK_HEIGHT}
				dress={season?.dress}
			/>
			{season?.badge ? (
				<span
					className={styles.siteLogoBadge}
					style={
						{
							"--site-logo-badge-ink": season.dress.inks.a,
							"--site-logo-badge-ink-on-light": season.dress.inksOnLight.a,
						} as React.CSSProperties
					}
					aria-hidden="true"
				>
					{season.badge}
				</span>
			) : null}
		</>
	);
}

// own component so that hydration re-renders just the time instead of the whole layout
function EventStartTime({ startsAt }: { startsAt: number }) {
	const { formatRelativeDate, isLoaded } = useRelativeDayFormat();

	if (!isLoaded) {
		return <span className="invisible">Placeholder</span>;
	}

	return formatRelativeDate(startsAt);
}

function DesktopChatSidebar({ showLeaderboard }: { showLeaderboard: boolean }) {
	const chatContext = useChatContext();
	const layoutSize = useLayoutSize();

	if (!chatContext?.chatOpen || layoutSize !== "desktop") return null;

	return (
		<div
			className={clsx(
				styles.chatSidebar,
				showLeaderboard && styles.sidebarFuseSpace,
			)}
		>
			<ChatSidebar onClose={() => chatContext.setChatOpen(false)} />
		</div>
	);
}

/** Collapses the side nav from its top strip, or expands it again from the header; a form so it works without JavaScript too */
function SideNavCollapseForm({
	collapsed,
	onToggle,
	unseenFriendRequests,
}: {
	collapsed: boolean;
	onToggle: () => void;
	unseenFriendRequests: number;
}) {
	const location = useLocation();

	return (
		<form
			method="post"
			action={SIDENAV_ACTION}
			className={styles.sideNavCollapseForm}
			onSubmit={(event) => {
				event.preventDefault();
				onToggle();
			}}
		>
			<input type="hidden" name="collapsed" value={String(!collapsed)} />
			<input
				type="hidden"
				name="returnTo"
				value={`${location.pathname}${location.search}`}
			/>
			<SideNavCollapseButton
				type="submit"
				className={styles.sideNavCollapseButton}
				showNotificationDotIfUnseen={collapsed}
				badgeCount={collapsed ? unseenFriendRequests : 0}
				testId="sidenav-collapse-button"
			/>
		</form>
	);
}

function SideNavCollapseButton({
	className,
	showNotificationDotIfUnseen,
	badgeCount,
	testId,
	...buttonProps
}: {
	className?: string;
	showNotificationDotIfUnseen: boolean;
	badgeCount?: number;
	testId?: string;
} & Pick<SendouButtonProps, "type" | "popoverTarget">) {
	const { t } = useTranslation(["friends"]);
	const { showUnseenDot } = useNotifications();
	const showNotificationDot = showNotificationDotIfUnseen && showUnseenDot;

	return (
		<div className={styles.sideNavCollapseButtonContainer} data-testid={testId}>
			<SendouButton
				className={className}
				variant="minimal"
				size="small"
				shape="square"
				icon={<PanelLeft />}
				{...buttonProps}
			/>
			{showNotificationDot ? <NotificationDot /> : null}
			{badgeCount ? (
				<span
					className={clsx(styles.sideNavCollapseBadge, {
						[styles.sideNavCollapseBadgeLeft]: showNotificationDot,
					})}
					role="status"
					aria-label={t("friends:unseenRequests", { count: badgeCount })}
				>
					{badgeCount}
				</span>
			) : null}
		</div>
	);
}

function PageIcon({ crumb }: { crumb: Breadcrumb }) {
	const [isErrored, setIsErrored] = React.useState(false);

	if (crumb.type !== "IMAGE") {
		return null;
	}

	const lastPathSegment = crumb.imgPath.split("/").pop() ?? "";
	const isExternal = lastPathSegment.includes(".");
	// an <img> can finish loading (and fail) before React hydrates and attaches onError, so that
	// error is missed — re-check on mount and fall back manually so SSR'd icons still heal
	const checkAlreadyErrored = (img: HTMLImageElement | null) => {
		if (img?.complete && img.naturalWidth === 0) setIsErrored(true);
	};

	const identiconSrc =
		isErrored && crumb.identiconInput
			? generateIdenticon(crumb.identiconInput)
			: null;

	return (
		<div className={styles.pageIconWrapper}>
			{isExternal ? (
				<img
					ref={checkAlreadyErrored}
					src={identiconSrc ?? smallImageUrl(crumb.imgPath)}
					alt=""
					className={clsx(styles.pageIcon, "rounded")}
					width={28}
					height={28}
					onError={() => setIsErrored(true)}
				/>
			) : (
				<Image
					path={crumb.imgPath}
					alt=""
					className={styles.pageIcon}
					width={20}
					height={20}
				/>
			)}
		</div>
	);
}

function SideNavUserPanel() {
	const { t } = useTranslation();
	const location = useLocation();
	const user = useUser();
	const { notifications, unseenIds, showUnseenDot } = useNotifications();

	if (user) {
		return (
			<>
				<OwnPresencePopover triggerClassName={styles.sideNavFooterUser} />
				<div className={styles.sideNavFooterActions}>
					{user.team ? (
						<Link
							to={teamPage(user.team.customUrl)}
							prefetch="intent"
							className={styles.sideNavFooterButton}
							aria-label={t("header.myTeam")}
							title={t("header.myTeam")}
						>
							{user.team.avatarUrl ? (
								<img
									src={smallImageUrl(user.team.avatarUrl)}
									alt=""
									className={styles.sideNavFooterTeamAvatar}
									width={22}
									height={22}
									loading="lazy"
								/>
							) : (
								<Image path={navIconUrl("t")} alt="" width={22} height={22} />
							)}
						</Link>
					) : null}
					<div
						className={styles.sideNavFooterNotification}
						key={location.pathname}
					>
						{showUnseenDot ? (
							<NotificationDot
								className={styles.sideNavFooterUnseenDot}
								testId="notifications-bell-dot"
							/>
						) : null}
						<NotificationPopover
							notifications={notifications}
							unseenIds={unseenIds}
							triggerClassName={styles.sideNavFooterButton}
						/>
					</div>
					<Link
						to={SETTINGS_PAGE}
						prefetch="intent"
						className={styles.sideNavFooterButton}
					>
						<Settings />
					</Link>
				</div>
			</>
		);
	}

	return (
		<>
			<LogInButtonContainer>
				<SendouButton type="submit" size="small" icon={<LogIn />}>
					{t("header.login.discord")}
				</SendouButton>
			</LogInButtonContainer>
			<div className={styles.sideNavFooterActions}>
				<Link
					to={SETTINGS_PAGE}
					prefetch="intent"
					className={styles.sideNavFooterButton}
				>
					<Settings />
				</Link>
			</div>
		</>
	);
}
