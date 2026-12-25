import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import clsx from "clsx";
import {
	type Accessor,
	createDeferred,
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	Errored,
	For,
	Loading,
	lazy,
	omit,
	onFlush,
	onSettled,
	Show,
} from "solid-js";
import { useUser } from "~/features/auth/core/user";
import { ScheduleNudge } from "~/features/availability/components/ScheduleNudge";
import { useChatContext } from "~/features/chat/ChatProvider";
import * as friendsMutations from "~/features/friends/api/friends-mutations";
import { FriendMenu } from "~/features/friends/components/FriendMenu";
import * as FriendOrder from "~/features/friends/core/FriendOrder";
import { useLiveFriendOrder } from "~/features/friends/friends-hooks";
import { useGlobalStatus } from "~/features/global-status/GlobalStatusProvider";
import * as layoutMutations from "~/features/layout/api/layout-mutations";
import type { SitePreferences } from "~/features/layout/api/root-queries";
import { useLayoutData } from "~/features/layout/LayoutDataProvider";
import { OwnPresencePopover } from "~/features/presence/components/OwnPresencePopover";
import { useRelativeDayFormat } from "~/hooks/intl/useRelativeDayFormat";
import { useClosePopoversOnNavigation } from "~/hooks/useClosePopoversOnNavigation";
import { MOBILE_LAYOUT_QUERY, useLayoutSize } from "~/hooks/useLayoutSize";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useMutation } from "~/hooks/useMutation";
import { useScrollLock } from "~/hooks/useScrollLock";
import { useUnseenFriendRequests } from "~/hooks/useUnseenFriendRequests";
import { useVisualViewport } from "~/hooks/useVisualViewport";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useMatches } from "~/modules/page-routes/matches";
import { useSearchParam } from "~/modules/search-params/hooks";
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
import { SendouButton } from "../elements/Button";
import { isOwnToggle } from "../elements/Popover";
import { Flipper } from "../Flipper";
import { FuseZone, useAdsShown } from "../fuse/Fuse";
import { Image } from "../Image";
import {
	Calendar,
	ChevronRight,
	LogIn,
	PanelLeft,
	Settings,
	Tv,
	Users,
} from "../icons/lucide";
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
const AuthErrorDialog = lazy(() => import("./AuthErrorDialog"), {
	export: "AuthErrorDialog",
});

/** Loading-bar track inside the header that NProgress mounts into; styled in common.css. */
export const NPROGRESS_ANCHOR_ID = "nprogress-anchor";

function useBreadcrumbData() {
	const { t } = useTranslation();
	const matches = useMatches();

	// async only while a route's breadcrumb reads a query, deferred as that may be one kept live
	const breadcrumbs = createDeferred(() => {
		const resolved = [...matches()].reverse().map((match) => {
			const handle = match.handle as SendouRouteHandle | undefined;

			return handle?.breadcrumb?.({
				match: match as never,
				t: t as never,
			});
		});

		return resolved.some((result) => result instanceof Promise)
			? Promise.all(resolved).then(flattenBreadcrumbs)
			: flattenBreadcrumbs(
					resolved as Array<Breadcrumb | Breadcrumb[] | undefined>,
				);
	});

	return {
		breadcrumbs,
		currentPageText: () => breadcrumbs().at(-1)?.text,
	};
}

function flattenBreadcrumbs(
	resolved: Array<Breadcrumb | Breadcrumb[] | undefined>,
): Breadcrumb[] {
	return resolved.flatMap((result) =>
		result ? (Array.isArray(result) ? result : [result]) : [],
	);
}

function useSideNavCollapsed(initialCollapsed: Accessor<boolean>) {
	const [collapsed, setCollapsed] = createSignal(() => initialCollapsed());
	const persistCollapsed = useMutation(layoutMutations.setSideNavCollapsed);

	const setCollapsedAndPersist = (value: boolean) => {
		// collapses now, not once the cookie is set
		onFlush(() => setCollapsed(value));
		void persistCollapsed(value);
	};

	return [collapsed, setCollapsedAndPersist] as const;
}

/** Hides the mobile header while scrolling down and brings it back on scrolling up; always `0` outside the mobile layout. */
function useNavOffset(header: () => HTMLElement | undefined) {
	const [navOffset, setNavOffset] = createSignal(0);
	let lastScrollY = 0;
	const isMobileLayout = useMediaQuery(MOBILE_LAYOUT_QUERY);

	const NAV_HEIGHT_FALLBACK = 55;
	const SCROLL_THRESHOLD_PX = 200;

	let scrollAccumulator = 0;

	const revealNav = () => {
		setNavOffset(0);
		scrollAccumulator = 0;
		lastScrollY = window.scrollY;
	};

	createEffect(isMobileLayout, (isMobile) => {
		if (!isMobile) return;

		lastScrollY = window.scrollY;
		scrollAccumulator = 0;

		const handleScroll = () => {
			const navHeight = header()?.offsetHeight ?? NAV_HEIGHT_FALLBACK;
			const currentScrollY = window.scrollY;
			const scrollDelta = currentScrollY - lastScrollY;

			const directionChanged =
				(scrollDelta > 0 && scrollAccumulator < 0) ||
				(scrollDelta < 0 && scrollAccumulator > 0);

			if (directionChanged) {
				scrollAccumulator = 0;
			}

			scrollAccumulator += scrollDelta;

			if (Math.abs(scrollAccumulator) >= SCROLL_THRESHOLD_PX) {
				const overflow =
					scrollAccumulator > 0
						? scrollAccumulator - SCROLL_THRESHOLD_PX
						: scrollAccumulator + SCROLL_THRESHOLD_PX;

				setNavOffset((prevOffset) => {
					const newOffset = prevOffset - overflow;
					return Math.max(-navHeight, Math.min(0, newOffset));
				});

				scrollAccumulator =
					scrollAccumulator > 0 ? SCROLL_THRESHOLD_PX : -SCROLL_THRESHOLD_PX;
			}

			lastScrollY = currentScrollY;
		};

		window.addEventListener("scroll", handleScroll, { passive: true });

		return () => {
			window.removeEventListener("scroll", handleScroll);
			setNavOffset(0);
		};
	});

	return { navOffset, revealNav };
}

/**
 * Pops the scrolled-away mobile header back out when the global status
 * changes, so the change is seen the moment it happens.
 */
function useRevealNavOnStatusChange(revealNav: () => void) {
	const { status } = useGlobalStatus();
	const statusKey = createMemo(() => {
		const current = status();
		return current ? `${current.state}:${current.count ?? ""}` : null;
	});

	createEffect(statusKey, (key, previousKey) => {
		if (previousKey !== undefined && key !== previousKey) revealNav();
	});
}

export function Layout(props: {
	children: JSX.Element;
	sitePreferences: Pick<SitePreferences, "sidenavCollapsed" | "logoSeason">;
}) {
	const [sideNavCollapsed, setSideNavCollapsed] = useSideNavCollapsed(
		() => props.sitePreferences.sidenavCollapsed,
	);
	const logoSeason = () => props.sitePreferences.logoSeason;
	const sideNavId = createUniqueId();
	let sideNavElement: HTMLElement | undefined;
	const [sideNavDrawerOpen, setSideNavDrawerOpen] = createSignal(false);
	useClosePopoversOnNavigation(() => sideNavElement);
	useScrollLock(sideNavDrawerOpen);
	useVisualViewport();

	const { t } = useTranslation(["front", "common", "friends"]);
	const location = useLocation();
	const [authError] = useSearchParam(authErrorSearchParams, "authError");
	let headerElement: HTMLElement | undefined;
	const { navOffset, revealNav } = useNavOffset(() => headerElement);
	useRevealNavOnStatusChange(revealNav);

	const user = useUser();
	const layoutData = useLayoutData();
	const sidebarData = () => layoutData.sidebar();
	const events = () => sidebarData()?.events ?? [];
	const friends = useLiveFriendOrder(
		() => sidebarData()?.friends ?? [],
		FriendOrder.sidebar,
	);
	const deleteFriend = useMutation(friendsMutations.deleteFriend);
	const unseenFriendRequests = useUnseenFriendRequests(
		() => sidebarData()?.incomingFriendRequestIds ?? [],
	);
	const streams = () => sidebarData()?.streams ?? [];
	const memberships = createMemo(() => [
		...(sidebarData()?.teams ?? []),
		...(sidebarData()?.organizations ?? []),
	]);
	const showScheduleNudge = () => sidebarData()?.scheduleNudge ?? false;

	const isFrontPage = () => location.pathname === "/";

	const adsShown = useAdsShown();
	const showLeaderboard = () =>
		adsShown() && !location.pathname.includes("plans");

	return (
		<>
			<SideNav
				ref={(element: HTMLElement) => {
					sideNavElement = element;
				}}
				id={sideNavId}
				popover="auto"
				tabindex={-1}
				onToggle={(event) => {
					if (!isOwnToggle(event)) return;
					const open = event.newState === "open";
					setSideNavDrawerOpen(open);
					if (open) event.currentTarget.focus();
				}}
				class={clsx(
					styles.sideNavDrawer,
					showLeaderboard() && styles.sidebarFuseSpace,
				)}
				collapsed={sideNavCollapsed()}
				footer={
					<SideNavFooter>
						<SideNavUserPanel />
					</SideNavFooter>
				}
				top={<SiteTitle logoSeason={logoSeason()} />}
				topClass={styles.sideNavDrawerTop}
				topAction={
					<SideNavCollapseForm
						collapsed={false}
						onToggle={() => setSideNavCollapsed(true)}
						unseenFriendRequests={unseenFriendRequests()}
					/>
				}
				topCentered={isFrontPage()}
			>
				<SideNavHeader
					icon={<Calendar />}
					action={
						user() ? (
							<a href={EVENTS_PAGE} class={styles.viewAllLink}>
								{t("common:actions.viewAll")}
								<ChevronRight size={14} />
							</a>
						) : null
					}
				>
					{t("front:sideNav.myCalendar")}
				</SideNavHeader>
				{showScheduleNudge() ? <ScheduleNudge /> : null}
				<For
					each={events()}
					keyed={false}
					fallback={
						<div class={styles.sideNavEmpty}>{t("front:sideNav.noEvents")}</div>
					}
				>
					{(event) => (
						<ListLink
							to={event().url}
							imageUrl={event().logoUrl ?? undefined}
							user={event().user ?? undefined}
							subtitle={<EventStartTime startsAt={event().startsAt} />}
						>
							{event().scrimStatus === "booked"
								? t("front:sideNav.scrimVs", { opponent: event().name })
								: event().scrimStatus === "looking"
									? t("front:sideNav.lookingForScrim")
									: event().scrimStatus === "requestPending"
										? t("front:sideNav.scrimRequestPending")
										: event().name}
						</ListLink>
					)}
				</For>

				<SideNavHeader
					icon={<Users />}
					action={
						user() ? (
							<>
								{unseenFriendRequests() > 0 ? (
									<span
										class={styles.friendRequestsBadge}
										role="status"
										aria-label={t("friends:unseenRequests", {
											count: unseenFriendRequests(),
										})}
									>
										{unseenFriendRequests()}
									</span>
								) : null}
								<a href={FRIENDS_PAGE} class={styles.viewAllLink}>
									{t("common:actions.manage")}
									<ChevronRight size={14} />
								</a>
							</>
						) : null
					}
				>
					{t("front:sideNav.friends")}
				</SideNavHeader>
				{friends().length > 0 ? (
					<div class={styles.sideNavFriends}>
						<For each={friends()} keyed={(friend) => friend.id}>
							{(friend) => (
								<FriendMenu
									{...friend()}
									showPinBadge={friend().isPinned}
									onDeleteFriend={(friendshipId) =>
										void deleteFriend(friendshipId)
									}
								/>
							)}
						</For>
					</div>
				) : (
					<div class={styles.sideNavEmpty}>
						{user()
							? t("front:sideNav.friends.noFriends")
							: t("front:sideNav.friends.notLoggedIn")}
					</div>
				)}

				<SideNavHeader icon={<Tv />}>
					{t("front:sideNav.streams")}
				</SideNavHeader>
				{streams().length === 0 ? (
					<div class={styles.sideNavEmpty}>{t("front:sideNav.noStreams")}</div>
				) : null}
				<StreamListItems
					streams={streams()}
					isLoggedIn={Boolean(user())}
					savedTournamentIds={sidebarData()?.savedTournamentIds}
				/>
			</SideNav>
			<MobileNav sidebarData={sidebarData()} />
			<div class={styles.container}>
				<header
					ref={headerElement}
					class={styles.header}
					style={{
						transform: `translateY(${navOffset()}px)`,
					}}
				>
					<a
						href="/"
						class={[
							styles.siteLogo,
							styles.headerLogo,
							!sideNavCollapsed() && styles.headerLogoBesideSideNav,
						]}
						aria-label="sendou.ink"
					>
						<SiteLogoContent season={logoSeason()} />
					</a>
					<SideNavCollapseButton
						popovertarget={sideNavId}
						class={styles.sideNavModalTrigger}
						showNotificationDotIfUnseen={!sideNavDrawerOpen()}
						badgeCount={!sideNavDrawerOpen() ? unseenFriendRequests() : 0}
						testId="sidenav-modal-trigger"
					/>
					{sideNavCollapsed() ? (
						<SideNavCollapseForm
							collapsed
							onToggle={() => setSideNavCollapsed(false)}
							unseenFriendRequests={unseenFriendRequests()}
						/>
					) : null}
					<TopNavMenus
						memberships={memberships()}
						hoverPreviewDisabled={sideNavDrawerOpen()}
					/>
					<TopRightButtons
						showSupport={!user()?.roles.includes("MINOR_SUPPORT")}
						isLoggedIn={Boolean(user())}
					/>
					<div id={NPROGRESS_ANCHOR_ID} aria-hidden="true" />
				</header>
				{showLeaderboard() ? (
					<FuseZone
						id="fuse-header"
						fuseSlot="header"
						class="top-leaderboard"
					/>
				) : null}
				{props.children}
				<Footer />
			</div>
			<DesktopChatSidebar showLeaderboard={showLeaderboard()} />
			{typeof authError() === "string" ? (
				<Errored fallback={null}>
					<Loading>
						<AuthErrorDialog />
					</Loading>
				</Errored>
			) : null}
		</>
	);
}

type LogoSeason = SitePreferences["logoSeason"];

function SiteTitle(props: { logoSeason: LogoSeason }) {
	const location = useLocation();
	const { breadcrumbs, currentPageText } = useBreadcrumbData();

	const isFrontPage = () => location.pathname === "/";
	const hasBreadcrumbs = () => breadcrumbs().length > 0;

	return (
		<Flipper flipKey={isFrontPage()} class={styles.siteTitle}>
			<a
				href="/"
				class={styles.siteLogo}
				aria-label="sendou.ink"
				data-flip-id="site-logo"
			>
				<SiteLogoContent season={props.logoSeason} />
			</a>

			{hasBreadcrumbs() ? (
				<>
					<For each={breadcrumbs()} keyed={(crumb) => crumb.href}>
						{(crumb) => (
							<>
								<span class={styles.separator}>/</span>
								{location.pathname === crumb().href ||
								crumb().type !== "IMAGE" ? (
									<PageIcon crumb={crumb()} />
								) : (
									<a href={crumb().href} class={styles.breadcrumbLink}>
										<PageIcon crumb={crumb()} />
									</a>
								)}
							</>
						)}
					</For>

					{currentPageText() ? (
						<span class={[styles.pageName, "truncate"]}>
							{currentPageText()}
						</span>
					) : null}
				</>
			) : null}
		</Flipper>
	);
}

function SiteLogoContent(props: { season: LogoSeason }) {
	return (
		<>
			<WaveLogo
				geometry={SITE_LOGO_GEOMETRY}
				size={HEADER_LOGO_SIZE}
				heightWithoutTile={HEADER_MARK_HEIGHT}
				dress={props.season?.dress}
			/>
			<Show when={props.season?.badge ? props.season : null}>
				{(season) => (
					<span
						class={styles.siteLogoBadge}
						style={{
							"--site-logo-badge-ink": season().dress.inks.a,
							"--site-logo-badge-ink-on-light": season().dress.inksOnLight.a,
						}}
						aria-hidden="true"
					>
						{season().badge}
					</span>
				)}
			</Show>
		</>
	);
}

// own component so that only the time updates once the formatter has loaded
function EventStartTime(props: { startsAt: number }) {
	const { formatRelativeDate, isLoaded } = useRelativeDayFormat();

	return (
		<Show
			when={isLoaded()}
			fallback={<span class="invisible">Placeholder</span>}
		>
			{formatRelativeDate(props.startsAt)}
		</Show>
	);
}

function DesktopChatSidebar(props: { showLeaderboard: boolean }) {
	const chatContext = useChatContext();
	const layoutSize = useLayoutSize();

	return (
		<Show when={chatContext?.chatOpen() && layoutSize() === "desktop"}>
			<div
				class={[
					styles.chatSidebar,
					{ [styles.sidebarFuseSpace]: props.showLeaderboard },
				]}
			>
				<ChatSidebar onClose={() => chatContext?.setChatOpen(false)} />
			</div>
		</Show>
	);
}

/** Collapses the side nav from its top strip, or expands it again from the header; a form so it works without JavaScript too */
function SideNavCollapseForm(props: {
	collapsed: boolean;
	onToggle: () => void;
	unseenFriendRequests: number;
}) {
	const location = useLocation();

	return (
		<form
			method="post"
			action={SIDENAV_ACTION}
			class={styles.sideNavCollapseForm}
			onSubmit={(event) => {
				event.preventDefault();
				props.onToggle();
			}}
		>
			<input type="hidden" name="collapsed" value={String(!props.collapsed)} />
			<input
				type="hidden"
				name="returnTo"
				value={`${location.pathname}${location.search}`}
			/>
			<SideNavCollapseButton
				type="submit"
				class={styles.sideNavCollapseButton}
				showNotificationDotIfUnseen={props.collapsed}
				badgeCount={props.collapsed ? props.unseenFriendRequests : 0}
				testId="sidenav-collapse-button"
			/>
		</form>
	);
}

function SideNavCollapseButton(props: {
	class?: string;
	showNotificationDotIfUnseen: boolean;
	badgeCount?: number;
	testId?: string;
	type?: "submit" | "button";
	popovertarget?: string;
}) {
	const { t } = useTranslation(["friends"]);
	const { showUnseenDot } = useNotifications();
	const showNotificationDot = () =>
		props.showNotificationDotIfUnseen && showUnseenDot();
	const buttonProps = omit(
		props,
		"class",
		"showNotificationDotIfUnseen",
		"badgeCount",
		"testId",
	);

	return (
		<div
			class={styles.sideNavCollapseButtonContainer}
			data-testid={props.testId}
		>
			<SendouButton
				class={props.class}
				variant="minimal"
				size="small"
				shape="square"
				icon={<PanelLeft />}
				{...buttonProps}
			/>
			{showNotificationDot() ? <NotificationDot /> : null}
			{props.badgeCount ? (
				<span
					class={[
						styles.sideNavCollapseBadge,
						{ [styles.sideNavCollapseBadgeLeft]: showNotificationDot() },
					]}
					role="status"
					aria-label={t("friends:unseenRequests", { count: props.badgeCount })}
				>
					{props.badgeCount}
				</span>
			) : null}
		</div>
	);
}

function PageIcon(props: { crumb: Breadcrumb }) {
	return (
		<Show when={props.crumb.type === "IMAGE" ? props.crumb : null}>
			{(crumb) => <ImagePageIcon crumb={crumb()} />}
		</Show>
	);
}

function ImagePageIcon(props: {
	crumb: Extract<Breadcrumb, { type: "IMAGE" }>;
}) {
	const [isErrored, setIsErrored] = createSignal(false);
	let imageElement: HTMLImageElement | undefined;

	const isExternal = () =>
		(props.crumb.imgPath.split("/").pop() ?? "").includes(".");

	// an <img> can finish loading (and fail) before hydration attaches onError, so that
	// error is missed — re-check once settled and fall back manually so SSR'd icons still heal
	onSettled(() => {
		if (imageElement?.complete && imageElement.naturalWidth === 0) {
			setIsErrored(true);
		}
	});

	const identiconSrc = () =>
		isErrored() && props.crumb.identiconInput
			? generateIdenticon(props.crumb.identiconInput)
			: null;

	return (
		<div class={styles.pageIconWrapper}>
			{isExternal() ? (
				<img
					ref={imageElement}
					src={identiconSrc() ?? smallImageUrl(props.crumb.imgPath)}
					alt=""
					class={[styles.pageIcon, "rounded"]}
					width={28}
					height={28}
					onError={() => setIsErrored(true)}
				/>
			) : (
				<Image
					path={props.crumb.imgPath}
					alt=""
					class={styles.pageIcon}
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

	return (
		<Show
			when={user()}
			fallback={
				<>
					<LogInButtonContainer>
						<SendouButton type="submit" size="small" icon={<LogIn />}>
							{t("header.login.discord")}
						</SendouButton>
					</LogInButtonContainer>
					<div class={styles.sideNavFooterActions}>
						<a href={SETTINGS_PAGE} class={styles.sideNavFooterButton}>
							<Settings />
						</a>
					</div>
				</>
			}
		>
			{(loggedInUser) => (
				<>
					<OwnPresencePopover triggerClassName={styles.sideNavFooterUser} />
					<div class={styles.sideNavFooterActions}>
						<Show when={loggedInUser().team}>
							{(team) => (
								<a
									href={teamPage(team().customUrl)}
									class={styles.sideNavFooterButton}
									aria-label={t("header.myTeam")}
									title={t("header.myTeam")}
								>
									<Show
										when={team().avatarUrl}
										fallback={
											<Image
												path={navIconUrl("t")}
												alt=""
												width={22}
												height={22}
											/>
										}
									>
										{(avatarUrl) => (
											<img
												src={smallImageUrl(avatarUrl())}
												alt=""
												class={styles.sideNavFooterTeamAvatar}
												width={22}
												height={22}
												loading="lazy"
											/>
										)}
									</Show>
								</a>
							)}
						</Show>
						{/* re-created on navigation like React's `key={location.pathname}`, closing the popover */}
						<Show when={location.pathname} keyed>
							{(_pathname) => (
								<div class={styles.sideNavFooterNotification}>
									{showUnseenDot() ? (
										<NotificationDot
											class={styles.sideNavFooterUnseenDot}
											testId="notifications-bell-dot"
										/>
									) : null}
									<NotificationPopover
										notifications={notifications()}
										unseenIds={unseenIds()}
										triggerClassName={styles.sideNavFooterButton}
									/>
								</div>
							)}
						</Show>
						<a href={SETTINGS_PAGE} class={styles.sideNavFooterButton}>
							<Settings />
						</a>
					</div>
				</>
			)}
		</Show>
	);
}
