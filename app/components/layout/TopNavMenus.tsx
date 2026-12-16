import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import {
	createSignal,
	createUniqueId,
	For,
	flush,
	onFlush,
	onSettled,
	Show,
} from "solid-js";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import { isNavLinkActive } from "~/glue/nav-link";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { RootLoaderData } from "~/root-loader.server";
import { navIconUrl, userPage } from "~/utils/urls";
import { Avatar } from "../Avatar";
import { SendouPopover } from "../elements/Popover";
import { Spinner } from "../elements/Spinner";
import { Image } from "../Image";
import { LayoutGrid } from "../icons/lucide";
import { ADMIN_NAV_ITEM, showsStaffOnlyNavItems } from "./nav-items";
import styles from "./TopNavMenus.module.css";
import { usePendingNavigation } from "./usePendingNavigation";

const ICON_SIZE = 24;

const PAGES = {
	sendouq: { name: "sendouq", url: "q" },
	calendar: { name: "calendar", url: "calendar" },
	scrims: { name: "scrims", url: "scrims" },
	lobbies: { name: "lobbies", url: "lobbies" },
	lfg: { name: "lfg", url: "lfg" },
	luti: { name: "luti", url: "luti" },
	leaderboards: { name: "leaderboards", url: "leaderboards" },
	xsearch: { name: "xsearch", url: "xsearch" },
	trophies: { name: "trophies", url: "trophies" },
	builds: { name: "builds", url: "builds" },
	analyzer: { name: "analyzer", url: "analyzer" },
	objectDamageCalculator: {
		name: "object-damage-calculator",
		url: "object-damage-calculator",
	},
	compAnalyzer: { name: "comp-analyzer", url: "comp-analyzer" },
	plans: { name: "plans", url: "plans" },
	maps: { name: "maps", url: "maps" },
	scanner: { name: "scanner", url: "scanner" },
	articles: { name: "articles", url: "a" },
	vods: { name: "vods", url: "vods" },
	art: { name: "art", url: "art" },
	tierListMaker: { name: "tier-list-maker", url: "tier-list-maker" },
	links: { name: "links", url: "links" },
	plus: { name: "plus", url: "plus/suggestions" },
	admin: { ...ADMIN_NAV_ITEM, staffOnly: true },
} as const;

/** `name` is its `common:pages` key, also the nav icon unless `icon` is given */
type NavPage = (typeof PAGES)[keyof typeof PAGES];

const LUTI_PAGES: NavPage[] = Config.showLutiNavItem ? [PAGES.luti] : [];

/** The Menu's columns, grouped by what people come to do */
const NAV_GROUPS: Array<{
	name: "compete" | "learn" | "create" | "explore";
	pages: NavPage[];
}> = [
	{
		name: "compete",
		pages: [
			PAGES.sendouq,
			PAGES.calendar,
			PAGES.scrims,
			PAGES.lobbies,
			PAGES.lfg,
			...LUTI_PAGES,
		],
	},
	{
		name: "learn",
		pages: [
			PAGES.builds,
			PAGES.analyzer,
			PAGES.objectDamageCalculator,
			PAGES.compAnalyzer,
			PAGES.vods,
		],
	},
	{
		name: "create",
		pages: [
			PAGES.plans,
			PAGES.maps,
			PAGES.tierListMaker,
			PAGES.art,
			PAGES.scanner,
		],
	},
	{
		name: "explore",
		pages: [
			PAGES.leaderboards,
			PAGES.xsearch,
			PAGES.trophies,
			PAGES.articles,
			PAGES.links,
			PAGES.plus,
			PAGES.admin,
		],
	},
];

/** Shown as icons next to the Menu, most visited first, as many as the header has room for */
const QUICK_ACCESS_PAGES: NavPage[] = [
	PAGES.sendouq,
	PAGES.scrims,
	PAGES.calendar,
	PAGES.builds,
	PAGES.plans,
	PAGES.scanner,
	PAGES.vods,
	PAGES.analyzer,
	PAGES.objectDamageCalculator,
	PAGES.lobbies,
	PAGES.lfg,
	PAGES.leaderboards,
	PAGES.xsearch,
	PAGES.compAnalyzer,
	PAGES.maps,
	PAGES.tierListMaker,
	PAGES.art,
	PAGES.articles,
	PAGES.trophies,
	...LUTI_PAGES,
	PAGES.plus,
	PAGES.links,
];

/** A team or organization of the logged in user */
type Membership = NonNullable<RootLoaderData["sidebar"]>["teams"][number];

type ItemClickHandler = (
	event: MouseEvent & { currentTarget: HTMLAnchorElement },
	key: string,
) => void;

export function TopNavMenus(props: {
	/** the logged in user's teams and organizations, listed in the Menu's You group */
	memberships?: Membership[];
	/** e.g. while the side nav drawer is open, whose backdrop would cover the preview (clicking still opens the Menu) */
	hoverPreviewDisabled?: boolean;
}) {
	return (
		<nav class={styles.container} data-testid="top-nav">
			<NavMenu
				memberships={props.memberships ?? []}
				hoverPreviewDisabled={props.hoverPreviewDisabled ?? false}
			/>
			<QuickAccessIcons />
		</nav>
	);
}

function NavMenu(props: {
	memberships: Membership[];
	hoverPreviewDisabled: boolean;
}) {
	const { t } = useTranslation(["common", "front"]);
	const id = createUniqueId();
	const [isOpen, setIsOpen] = createSignal(false);
	const [isPreviewSuppressed, setIsPreviewSuppressed] = createSignal(false);
	const user = useUser();
	const pendingNavigation = usePendingNavigation({
		onShown: () => {
			setIsOpen(false);
			setIsPreviewSuppressed(true);
		},
	});

	const handleOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (!open) pendingNavigation.cancel();
	};

	const handleItemClick: ItemClickHandler = (event, key) => {
		// a click in the hover preview pins it, so it stays while the page loads.
		// Lands on its own, not held until the navigation is done
		if (pendingNavigation.start(event, key)) onFlush(() => setIsOpen(true));
	};

	const showStaffOnly = () => showsStaffOnlyNavItems(user());
	const visiblePages = (pages: NavPage[]) =>
		pages.filter((page) => !("staffOnly" in page) || showStaffOnly());
	const groupCount = () => NAV_GROUPS.length + (user() ? 1 : 0);

	// closed by the browser (click outside, Escape) away from the pointer,
	// the menu disappears at once instead of lingering as the hover preview.
	// `beforetoggle` does not bubble, so it is caught on the way down
	const onBeforeToggle = (event: Event) => {
		if (
			(event as ToggleEvent).newState === "closed" &&
			isOpen() &&
			!(event.currentTarget as HTMLElement).matches(":hover")
		) {
			setIsPreviewSuppressed(true);
			flush();
		}
	};

	return (
		<div
			ref={(el) =>
				el.addEventListener("beforetoggle", onBeforeToggle, { capture: true })
			}
			class={[
				styles.menuWrapper,
				{
					[styles.previewSuppressed]:
						isPreviewSuppressed() || props.hoverPreviewDisabled,
				},
			]}
		>
			<SendouPopover
				trigger={
					<button
						type="button"
						class={styles.menuButton}
						onPointerEnter={() => setIsPreviewSuppressed(false)}
					>
						<LayoutGrid class={styles.menuButtonIcon} />
						{t("front:mobileNav.menu")}
					</button>
				}
				popoverClassName={styles.menuPopover}
				placement="bottom start"
				isOpen={isOpen()}
				onOpenChange={handleOpenChange}
				keepContentMounted
			>
				<div class={styles.menuContent} data-group-count={groupCount()}>
					{NAV_GROUPS.map((group) => (
						<MenuGroup
							id={`${id}-${group.name}`}
							heading={t(`front:nav.${group.name}`)}
						>
							<For each={visiblePages(group.pages)}>
								{(page) => (
									<MenuItem
										itemKey={page.url}
										href={`/${page.url}`}
										label={t(`common:pages.${page.name}`)}
										image={
											<Image
												path={navIconUrl(iconOf(page))}
												alt=""
												size={ICON_SIZE}
												class={styles.menuItemImage}
											/>
										}
										pendingKey={pendingNavigation.pendingKey()}
										onClick={handleItemClick}
									/>
								)}
							</For>
						</MenuGroup>
					))}
					<Show when={user()}>
						{(loggedInUser) => (
							<MenuGroup id={`${id}-you`} heading={t("front:mobileNav.you")}>
								<MenuItem
									itemKey="user"
									href={userPage(loggedInUser())}
									label={loggedInUser().username}
									hasTitle
									image={
										<Avatar
											user={loggedInUser()}
											size="xxs"
											class={styles.menuItemImage}
										/>
									}
									pendingKey={pendingNavigation.pendingKey()}
									onClick={handleItemClick}
								/>
								<For
									each={props.memberships}
									keyed={(membership) => membership.url}
								>
									{(membership) => (
										<MenuItem
											itemKey={membership().url}
											href={membership().url}
											label={membership().name}
											hasTitle
											image={
												<Avatar
													url={membership().logoUrl}
													identiconInput={membership().name}
													size="xxs"
													class={styles.menuItemImage}
												/>
											}
											pendingKey={pendingNavigation.pendingKey()}
											onClick={handleItemClick}
										/>
									)}
								</For>
							</MenuGroup>
						)}
					</Show>
				</div>
			</SendouPopover>
		</div>
	);
}

function MenuGroup(props: {
	id: string;
	heading: string;
	children: JSX.Element;
}) {
	return (
		<section class={styles.menuGroup} aria-labelledby={props.id}>
			<h2 id={props.id} class={styles.menuGroupHeading}>
				{props.heading}
			</h2>
			{props.children}
		</section>
	);
}

function MenuItem(props: {
	/** identifies the item to `pendingKey` */
	itemKey: string;
	href: string;
	label: string;
	/** for a user made name, which can be cut off */
	hasTitle?: boolean;
	image: JSX.Element;
	/** The item whose page is loading, it shows a spinner. */
	pendingKey: string | null;
	onClick: ItemClickHandler;
}) {
	const isPending = () => props.pendingKey === props.itemKey;

	return (
		<a
			href={props.href}
			class={styles.menuItem}
			aria-busy={isPending() ? "true" : undefined}
			onClick={(event) => props.onClick(event, props.itemKey)}
		>
			{props.image}
			<span class="truncate" title={props.hasTitle ? props.label : undefined}>
				{props.label}
			</span>
			{isPending() ? <Spinner class={styles.pendingSpinner} /> : null}
		</a>
	);
}

/** Icons that don't fit wrap onto a cut off second line, and are taken out of the tab order once measured. */
function QuickAccessIcons() {
	const [fittingCount, setFittingCount] = createSignal(
		QUICK_ACCESS_PAGES.length,
	);
	let row!: HTMLDivElement;

	onSettled(() => {
		const observer = new ResizeObserver(() => {
			const icons = [...row.children] as HTMLElement[];
			const firstLineTop = icons[0]?.offsetTop;
			setFittingCount(
				icons.filter((icon) => icon.offsetTop === firstLineTop).length,
			);
		});
		observer.observe(row);

		return () => observer.disconnect();
	});

	return (
		<div
			class={styles.quickAccess}
			data-testid="top-nav-quick-access"
			ref={row}
		>
			{QUICK_ACCESS_PAGES.map((page, i) => (
				<QuickAccessLink page={page} isCutOff={i >= fittingCount()} />
			))}
		</div>
	);
}

function QuickAccessLink(props: { page: NavPage; isCutOff: boolean }) {
	const { t } = useTranslation(["common"]);
	const location = useLocation();
	const pageName = () => t(`common:pages.${props.page.name}`);
	const href = () => `/${props.page.url}`;

	return (
		<>
			{/* biome-ignore lint/a11y/useAnchorContent: hidden only while cut off from view */}
			<a
				href={href()}
				class={styles.quickAccessLink}
				title={pageName()}
				aria-label={pageName()}
				aria-current={
					isNavLinkActive(location.pathname, href(), false) ? "page" : undefined
				}
				tabindex={props.isCutOff ? -1 : undefined}
				aria-hidden={props.isCutOff ? "true" : undefined}
			>
				<Image path={navIconUrl(iconOf(props.page))} alt="" size={ICON_SIZE} />
			</a>
		</>
	);
}

function iconOf(page: NavPage) {
	return "icon" in page ? page.icon : page.name;
}
