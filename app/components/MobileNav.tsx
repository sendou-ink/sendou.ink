import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import {
	createEffect,
	createSignal,
	createUniqueId,
	For,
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
import type { SidebarData } from "~/features/layout/api/root-queries";
import { OwnPresencePicker } from "~/features/presence/components/OwnPresencePicker";
import { useOwnPresenceChoice } from "~/features/presence/presence-hooks";
import { useClosePopoversOnNavigation } from "~/hooks/useClosePopoversOnNavigation";
import { useHydrated } from "~/hooks/useHydrated";
import { useLayoutSize } from "~/hooks/useLayoutSize";
import { useMutation } from "~/hooks/useMutation";
import { useScrollLock } from "~/hooks/useScrollLock";
import { useUnseenFriendRequests } from "~/hooks/useUnseenFriendRequests";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	EVENTS_PAGE,
	FRIENDS_PAGE,
	navIconUrl,
	SENDOU_INK_BASE_URL,
	SETTINGS_PAGE,
	SUPPORT_PAGE,
	smallImageUrl,
	teamPage,
	userPage,
} from "~/utils/urls";
import { focusWithoutPanning } from "~/utils/visual-viewport";
import { Avatar } from "./Avatar";
import { EventsList } from "./EventsList";
import {
	SendouBottomSheet,
	SendouBottomSheetCloseButton,
} from "./elements/BottomSheet";
import { LinkButton } from "./elements/Button";
import { isOwnToggle } from "./elements/Popover";
import { Spinner } from "./elements/Spinner";
import { Image } from "./Image";
import {
	Calendar,
	ChevronRight,
	Heart,
	LogIn,
	Menu,
	MessageSquare,
	Settings,
	Tv,
	User,
	Users,
} from "./icons/lucide";
import { ChatSidebar } from "./layout/ChatSidebar";
import { LogInButtonContainer } from "./layout/LogInButtonContainer";
import {
	NotificationContent,
	useMarkNotificationsSeenWhileOpen,
	useNotifications,
} from "./layout/NotificationPopover";
import {
	ADMIN_NAV_ITEM,
	navItems,
	showsStaffOnlyNavItems,
} from "./layout/nav-items";
import { usePendingNavigation } from "./layout/usePendingNavigation";
import styles from "./MobileNav.module.css";
import { NotificationDot } from "./NotificationDot";
import { ShareUrlButton } from "./ShareUrlButton";
import { StreamListItems } from "./StreamListItems";

type PanelType = (typeof PANEL_TYPES)[number];
type PanelIds = Record<PanelType, string>;
type PanelToggleHandler = (
	event: ToggleEvent & { currentTarget: HTMLDivElement },
) => void;
type TabClickHandler = (
	event: MouseEvent & { currentTarget: HTMLButtonElement },
) => void;
type ItemClickHandler = (
	event: MouseEvent & { currentTarget: HTMLAnchorElement },
	key: string,
) => void;

const MOBILE_NAV_ID = "mobile-nav";
const PANEL_TYPES = ["menu", "friends", "tourneys", "chat", "you"] as const;

/**
 * The bottom tab bar and its panels. The panels are native popovers opened by
 * the tabs; opening one closes the other and the tab bar stays usable
 * underneath. The state here only mirrors them. The menu and the chat open
 * before hydration too; the other panels mount their contents on first open,
 * so their tabs work only once hydrated.
 *
 * The bar itself is a manual popover shown on hydration so it lives in the top
 * layer; before that it is a plain fixed bar.
 *
 * Once hydrated, while a panel is open every tab targets it, so pressing a tab
 * does not light dismiss it. The tab's click then swaps the panels in one go,
 * as on touch devices the click can come frames after the press.
 */
export function MobileNav(props: { sidebarData: SidebarData | undefined }) {
	const [activePanel, setActivePanel] = createSignal<PanelType | null>(null);
	const [skipAnimation, setSkipAnimation] = createSignal(false);
	let rootElement: HTMLDivElement | undefined;
	const user = useUser();
	const { showUnseenDot } = useNotifications();
	const chatContext = useChatContext();
	const uid = createUniqueId();
	const panelIds = Object.fromEntries(
		PANEL_TYPES.map((panel) => [panel, `${uid}-${panel}`]),
	) as PanelIds;

	useScrollLock(() => activePanel() !== null);
	useClosePopoversOnNavigation(() => rootElement);
	const pendingNavigation = usePendingNavigation();

	onSettled(() => {
		// a panel can be opened before hydration, its toggle event long gone
		const openPanel = PANEL_TYPES.find((panel) =>
			document.getElementById(panelIds[panel])?.matches(":popover-open"),
		);
		if (openPanel) {
			setActivePanel(openPanel);
			if (openPanel === "chat") {
				chatContext?.setChatOpen(true);
			}
		}

		const root = rootElement;
		if (!root || root.matches(":popover-open")) return;
		root.showPopover();
	});

	// currently only used to open chat when clicking on a mention notification
	const layoutSize = useLayoutSize();
	let handledChatOpenRequest: number | null = null;

	createEffect(
		() => ({
			chatOpenRequest: chatContext?.chatOpenRequest() ?? 0,
			isMobileLayout: layoutSize() === "mobile",
		}),
		({ chatOpenRequest, isMobileLayout }) => {
			if (
				handledChatOpenRequest === null ||
				chatOpenRequest === handledChatOpenRequest
			) {
				handledChatOpenRequest = chatOpenRequest;
				return;
			}
			handledChatOpenRequest = chatOpenRequest;
			if (!isMobileLayout) return;

			// after the navigation the request came with has closed the open popovers
			onFlush(() => {
				const chatPanel = document.getElementById(panelIds.chat);
				if (chatPanel && !chatPanel.matches(":popover-open")) {
					chatPanel.showPopover();
				}
			});
		},
	);

	const hasFriendToJoin = () =>
		props.sidebarData?.friends.some(
			(f) => f.activityType === "SENDOUQ" || f.activityType === "LOBBY",
		) ?? false;
	const unseenFriendRequests = useUnseenFriendRequests(
		() => props.sidebarData?.incomingFriendRequestIds ?? [],
	);

	const onPanelToggle =
		(panel: PanelType): PanelToggleHandler =>
		(event) => {
			if (!isOwnToggle(event)) return;

			const open = event.newState === "open";
			if (panel === "menu" && !open) {
				pendingNavigation.cancel();
			}
			setActivePanel((current) =>
				open ? panel : current === panel ? null : current,
			);
			if (panel === "chat") {
				chatContext?.setChatOpen(open);
			}
		};

	const onTabClick =
		(panel: PanelType): TabClickHandler =>
		(event) => {
			const target = document.getElementById(panelIds[panel]);
			if (!target) return;
			event.preventDefault();

			if (target.matches(":popover-open")) {
				target.hidePopover();
				return;
			}

			// a panel taking another one's place appears in place instead of sliding up again
			setSkipAnimation(activePanel() !== null);
			setActivePanel(panel);
			target.showPopover({ source: event.currentTarget });
		};

	return (
		<div
			id={MOBILE_NAV_ID}
			class={styles.mobileNav}
			ref={rootElement}
			popover="manual"
		>
			<MenuPanel
				id={panelIds.menu}
				streams={props.sidebarData?.streams ?? []}
				savedTournamentIds={props.sidebarData?.savedTournamentIds}
				skipAnimation={skipAnimation()}
				onToggle={onPanelToggle("menu")}
				pendingKey={pendingNavigation.pendingKey()}
				onItemClick={pendingNavigation.start}
			/>

			<Show when={user()}>
				<FriendsPanel
					id={panelIds.friends}
					friends={props.sidebarData?.friends ?? []}
					skipAnimation={skipAnimation()}
					onToggle={onPanelToggle("friends")}
				/>
				<TourneysPanel
					id={panelIds.tourneys}
					events={props.sidebarData?.events ?? []}
					showScheduleNudge={props.sidebarData?.scheduleNudge ?? false}
					skipAnimation={skipAnimation()}
					onToggle={onPanelToggle("tourneys")}
				/>
				<ChatPanel
					id={panelIds.chat}
					isOpen={activePanel() === "chat"}
					skipAnimation={skipAnimation()}
					onToggle={onPanelToggle("chat")}
				/>
				<YouPanel
					id={panelIds.you}
					isOpen={activePanel() === "you"}
					skipAnimation={skipAnimation()}
					onToggle={onPanelToggle("you")}
				/>
			</Show>

			<MobileTabBar
				panelIds={panelIds}
				activePanel={activePanel()}
				onTabClick={onTabClick}
				isLoggedIn={Boolean(user())}
				hasUnseenNotifications={showUnseenDot()}
				hasFriendToJoin={hasFriendToJoin()}
				unseenFriendRequests={unseenFriendRequests()}
			/>
		</div>
	);
}

function MobileTabBar(props: {
	panelIds: PanelIds;
	activePanel: PanelType | null;
	onTabClick: (panel: PanelType) => TabClickHandler;
	isLoggedIn: boolean;
	hasUnseenNotifications: boolean;
	hasFriendToJoin: boolean;
	unseenFriendRequests: number;
}) {
	const { t } = useTranslation(["front", "common"]);
	const chatContext = useChatContext();
	const isHydrated = useHydrated();
	const popoverTarget = (panel: PanelType, worksBeforeHydration = false) =>
		props.activePanel !== null
			? props.panelIds[props.activePanel]
			: isHydrated() || worksBeforeHydration
				? props.panelIds[panel]
				: undefined;

	return (
		<nav class={styles.tabBar}>
			<MobileTab
				icon={<Menu />}
				label={t("front:mobileNav.menu")}
				popoverTarget={popoverTarget("menu", true)}
				isActive={props.activePanel === "menu"}
				onClick={props.onTabClick("menu")}
			/>

			{props.isLoggedIn ? (
				<>
					<MobileTab
						icon={<Users />}
						label={t("front:mobileNav.friends")}
						popoverTarget={popoverTarget("friends")}
						isActive={props.activePanel === "friends"}
						onClick={props.onTabClick("friends")}
						showNotificationDot={props.hasFriendToJoin}
						badgeCount={props.unseenFriendRequests}
						badgeLeft={props.hasFriendToJoin}
					/>
					<MobileTab
						icon={<Calendar />}
						label={t("front:sideNav.myCalendar")}
						popoverTarget={popoverTarget("tourneys")}
						isActive={props.activePanel === "tourneys"}
						onClick={props.onTabClick("tourneys")}
					/>
					<MobileTab
						icon={<MessageSquare />}
						label={t("front:mobileNav.chat")}
						popoverTarget={popoverTarget("chat", true)}
						isActive={props.activePanel === "chat"}
						onClick={props.onTabClick("chat")}
						unreadCount={chatContext?.totalUnreadCount()}
					/>
					<MobileTab
						icon={<User />}
						label={t("front:mobileNav.you")}
						popoverTarget={popoverTarget("you")}
						isActive={props.activePanel === "you"}
						onClick={props.onTabClick("you")}
						showNotificationDot={props.hasUnseenNotifications}
					/>
				</>
			) : (
				<LogInButtonContainer>
					<button type="submit" class={styles.tab}>
						<span class={styles.tabIcon}>
							<LogIn />
						</span>
						<span>{t("front:mobileNav.login")}</span>
					</button>
				</LogInButtonContainer>
			)}
		</nav>
	);
}

function MobileTab(props: {
	icon: JSX.Element;
	label: string;
	popoverTarget?: string;
	isActive: boolean;
	onClick: TabClickHandler;
	showNotificationDot?: boolean;
	unreadCount?: number;
	badgeCount?: number;
	badgeLeft?: boolean;
}) {
	const count = () => props.unreadCount ?? props.badgeCount;

	return (
		<button
			type="button"
			class={styles.tab}
			data-active={String(props.isActive)}
			popovertarget={props.popoverTarget}
			onClick={(event) => props.onClick(event)}
		>
			<span class={styles.tabIcon}>
				{props.icon}
				{props.showNotificationDot ? <NotificationDot /> : null}
				{count() ? (
					<span
						class={[
							styles.tabBadge,
							{ [styles.tabBadgeLeft]: props.badgeLeft },
						]}
					>
						{count()}
					</span>
				) : null}
			</span>
			<span>{props.label}</span>
		</button>
	);
}

function MenuPanel(props: {
	id: string;
	streams: SidebarData["streams"];
	savedTournamentIds?: number[];
	skipAnimation: boolean;
	onToggle: PanelToggleHandler;
	/** The item whose page is loading, it shows a spinner. */
	pendingKey: string | null;
	onItemClick: ItemClickHandler;
}) {
	const { t } = useTranslation(["front", "common"]);
	const user = useUser();
	const location = useLocation();
	const titleId = () => `${props.id}-title`;
	const menuItems = (): Array<{ name: string; url: string; icon?: string }> =>
		showsStaffOnlyNavItems(user()) ? [...navItems, ADMIN_NAV_ITEM] : navItems;

	return (
		<div
			id={props.id}
			popover="auto"
			role="dialog"
			aria-labelledby={titleId()}
			class={[
				styles.menuOverlay,
				{ [styles.noAnimation]: props.skipAnimation },
			]}
			onToggle={(event) => props.onToggle(event)}
		>
			<div class={styles.panelDialog}>
				<header class={styles.menuHeader}>
					<div class={styles.panelIconContainer}>
						<Menu size={18} />
					</div>
					<h2 id={titleId()} class={styles.panelTitle}>
						{t("front:mobileNav.menu")}
					</h2>
					<div class={styles.menuHeaderActions}>
						{!user()?.roles.includes("MINOR_SUPPORT") ? (
							<LinkButton
								to={SUPPORT_PAGE}
								size="small"
								icon={<Heart />}
								variant="ghost"
							>
								{t("common:pages.support")}
							</LinkButton>
						) : null}
						<ShareUrlButton
							variant="ghost"
							shape="square"
							url={`${SENDOU_INK_BASE_URL}${location.pathname}${location.search}`}
						/>
						<SendouBottomSheetCloseButton sheetId={props.id} />
					</div>
				</header>

				<nav aria-label={t("front:mobileNav.menu")}>
					<ul class={styles.navGrid}>
						<For each={menuItems()}>
							{(item) => (
								<li>
									<a
										href={`/${item.url}`}
										class={styles.navItem}
										aria-busy={
											props.pendingKey === item.url ? "true" : undefined
										}
										onClick={(event) => props.onItemClick(event, item.url)}
									>
										<div class={styles.navItemImage}>
											<Image
												path={navIconUrl(item.icon ?? item.name)}
												height={32}
												width={32}
												alt=""
											/>
											{props.pendingKey === item.url ? (
												<Spinner class={styles.navItemSpinner} />
											) : null}
										</div>
										<span>{t(`common:pages.${item.name}` as any)}</span>
									</a>
								</li>
							)}
						</For>
					</ul>
				</nav>

				<section>
					<header class={styles.menuHeader}>
						<div class={styles.panelIconContainer}>
							<Tv size={18} />
						</div>
						<h3 class={styles.panelTitle}>{t("front:sideNav.streams")}</h3>
					</header>
					{props.streams.length === 0 ? (
						<div class={styles.sideNavEmpty}>
							{t("front:sideNav.noStreams")}
						</div>
					) : null}
					<ul class={styles.streamsList}>
						<StreamListItems
							streams={props.streams}
							isLoggedIn={Boolean(user())}
							savedTournamentIds={props.savedTournamentIds}
						/>
					</ul>
				</section>
			</div>
		</div>
	);
}

function FriendsPanel(props: {
	id: string;
	friends: SidebarData["friends"];
	skipAnimation: boolean;
	onToggle: PanelToggleHandler;
}) {
	const { t } = useTranslation(["front", "common"]);
	const orderedFriends = useLiveFriendOrder(
		() => props.friends,
		FriendOrder.sidebar,
	);
	const deleteFriend = useMutation(friendsMutations.deleteFriend);

	return (
		<SendouBottomSheet
			id={props.id}
			title={t("front:sideNav.friends")}
			icon={<Users size={18} />}
			headerActions={
				<a href={FRIENDS_PAGE} class={styles.panelHeaderLink}>
					{t("common:actions.manage")}
					<ChevronRight size={14} />
				</a>
			}
			skipAnimation={props.skipAnimation}
			onToggle={props.onToggle}
		>
			<For
				each={orderedFriends()}
				keyed={(friend) => friend.id}
				fallback={
					<div class={styles.sideNavEmpty}>
						{t("front:sideNav.friends.noFriends")}
					</div>
				}
			>
				{(friend) => (
					<FriendMenu
						{...friend()}
						showPinBadge={friend().isPinned}
						onDeleteFriend={(friendshipId) => void deleteFriend(friendshipId)}
					/>
				)}
			</For>
		</SendouBottomSheet>
	);
}

function TourneysPanel(props: {
	id: string;
	events: SidebarData["events"];
	showScheduleNudge: boolean;
	skipAnimation: boolean;
	onToggle: PanelToggleHandler;
}) {
	const { t } = useTranslation(["front", "common"]);

	return (
		<SendouBottomSheet
			id={props.id}
			title={t("front:sideNav.myCalendar")}
			icon={<Calendar size={18} />}
			skipAnimation={props.skipAnimation}
			onToggle={props.onToggle}
		>
			{props.showScheduleNudge ? <ScheduleNudge panel /> : null}
			<EventsList events={props.events} />
			<a href={EVENTS_PAGE} class={styles.panelSectionLink}>
				{t("common:actions.viewAll")}
				<ChevronRight size={14} />
			</a>
		</SendouBottomSheet>
	);
}

function YouPanel(props: {
	id: string;
	isOpen: boolean;
	skipAnimation: boolean;
	onToggle: PanelToggleHandler;
}) {
	const { t } = useTranslation(["front", "common"]);
	const user = useUser();
	const { notifications, unseenIds } = useNotifications();
	const ownPresence = useOwnPresenceChoice();
	useMarkNotificationsSeenWhileOpen(unseenIds, () => props.isOpen);

	return (
		<Show when={user()}>
			{(loggedInUser) => (
				<SendouBottomSheet
					id={props.id}
					title={t("front:mobileNav.you")}
					icon={<User size={18} />}
					skipAnimation={props.skipAnimation}
					onToggle={props.onToggle}
				>
					<div class={styles.youPanelUserRow}>
						<a href={userPage(loggedInUser())} class={styles.youPanelUser}>
							<Avatar
								user={loggedInUser()}
								size="sm"
								status={ownPresence.status()}
							/>
							<span class={[styles.youPanelUsername, "truncate"]}>
								{loggedInUser().username}
							</span>
						</a>
						<Show when={loggedInUser().team}>
							{(team) => (
								<a
									href={teamPage(team().customUrl)}
									class={styles.youPanelSettingsButton}
									aria-label={t("common:header.myTeam")}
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
												class={styles.youPanelTeamAvatar}
												width={22}
												height={22}
												loading="lazy"
											/>
										)}
									</Show>
								</a>
							)}
						</Show>
						<a
							href={SETTINGS_PAGE}
							class={styles.youPanelSettingsButton}
							aria-label={t("common:pages.settings")}
						>
							<Settings size={18} />
						</a>
					</div>

					<OwnPresencePicker
						choice={ownPresence.choice()}
						onPick={ownPresence.pickChoice}
						class={styles.youPanelPresence}
					/>

					<NotificationContent
						notifications={notifications()}
						isOpen={props.isOpen}
					/>
				</SendouBottomSheet>
			)}
		</Show>
	);
}

/** The chat needs JavaScript regardless, so unlike the other panels this one fills in only once open. */
function ChatPanel(props: {
	id: string;
	isOpen: boolean;
	skipAnimation: boolean;
	onToggle: PanelToggleHandler;
}) {
	const { t } = useTranslation(["front"]);
	let panelElement: HTMLDivElement | undefined;

	return (
		<div
			ref={panelElement}
			id={props.id}
			popover="auto"
			role="dialog"
			aria-label={t("front:mobileNav.chat")}
			class={[
				styles.menuOverlay,
				{ [styles.noAnimation]: props.skipAnimation },
			]}
			onToggle={(event) => props.onToggle(event)}
			onTouchEnd={focusWithoutPanning}
		>
			<div class={styles.panelDialog}>
				{props.isOpen ? (
					<ChatSidebar onClose={() => panelElement?.hidePopover()} />
				) : null}
			</div>
		</div>
	);
}
