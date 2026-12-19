import clsx from "clsx";
import { LayoutGrid } from "lucide-react";
import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link, NavLink } from "react-router";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import type { RootLoaderData } from "~/root";
import { navIconUrl, userPage } from "~/utils/urls";
import { Avatar } from "../Avatar";
import { SendouPopover } from "../elements/Popover";
import { Spinner } from "../elements/Spinner";
import { Image } from "../Image";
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

export function TopNavMenus({
	memberships = [],
	hoverPreviewDisabled = false,
}: {
	/** the logged in user's teams and organizations, listed in the Menu's You group */
	memberships?: Membership[];
	/** e.g. while the side nav drawer is open, whose backdrop would cover the preview (clicking still opens the Menu) */
	hoverPreviewDisabled?: boolean;
}) {
	return (
		<nav className={styles.container} data-testid="top-nav">
			<NavMenu
				memberships={memberships}
				hoverPreviewDisabled={hoverPreviewDisabled}
			/>
			<QuickAccessIcons />
		</nav>
	);
}

function NavMenu({
	memberships,
	hoverPreviewDisabled,
}: {
	memberships: Membership[];
	hoverPreviewDisabled: boolean;
}) {
	const { t } = useTranslation(["common", "front"]);
	const id = useId();
	const [isOpen, setIsOpen] = useState(false);
	const [isPreviewSuppressed, setIsPreviewSuppressed] = useState(false);
	const user = useUser();
	const pendingNavigation = usePendingNavigation({
		onShown: () => {
			setIsOpen(false);
			setIsPreviewSuppressed(true);
		},
	});
	const { pendingKey } = pendingNavigation;

	const handleOpenChange = (open: boolean) => {
		setIsOpen(open);
		if (!open) pendingNavigation.cancel();
	};

	const handleItemClick = (event: React.MouseEvent, key: string) => {
		// a click in the hover preview pins it, so it stays while the page loads
		if (pendingNavigation.start(event, key)) setIsOpen(true);
	};
	const showStaffOnly = showsStaffOnlyNavItems(user);

	const pageGroups: MenuGroup[] = NAV_GROUPS.map((group) => ({
		name: group.name,
		heading: t(`front:nav.${group.name}`),
		items: group.pages
			.filter((page) => !("staffOnly" in page) || showStaffOnly)
			.map((page) => ({
				key: page.url,
				to: `/${page.url}`,
				image: (
					<Image
						path={navIconUrl(iconOf(page))}
						alt=""
						size={ICON_SIZE}
						className={styles.menuItemImage}
					/>
				),
				label: t(`common:pages.${page.name}`),
			})),
	}));
	const ownGroup: MenuGroup | null = user
		? {
				name: "you",
				heading: t("front:mobileNav.you"),
				items: [
					{
						key: "user",
						to: userPage(user),
						image: (
							<Avatar user={user} size="xxs" className={styles.menuItemImage} />
						),
						label: user.username,
					},
					...memberships.map((membership) => ({
						key: membership.url,
						to: membership.url,
						image: (
							<Avatar
								url={membership.logoUrl}
								identiconInput={membership.name}
								size="xxs"
								className={styles.menuItemImage}
							/>
						),
						label: membership.name,
					})),
				],
			}
		: null;
	const menuGroups = ownGroup ? [...pageGroups, ownGroup] : pageGroups;

	return (
		<div
			className={clsx(styles.menuWrapper, {
				[styles.previewSuppressed]: isPreviewSuppressed || hoverPreviewDisabled,
			})}
			onBeforeToggle={(event) => {
				// closed by the browser (click outside, Escape) away from the pointer,
				// the menu disappears at once instead of lingering as the hover preview
				if (
					event.newState === "closed" &&
					isOpen &&
					!event.currentTarget.matches(":hover")
				) {
					flushSync(() => setIsPreviewSuppressed(true));
				}
			}}
		>
			<SendouPopover
				trigger={
					<button
						type="button"
						className={styles.menuButton}
						onPointerEnter={() => setIsPreviewSuppressed(false)}
					>
						<LayoutGrid className={styles.menuButtonIcon} />
						{t("front:mobileNav.menu")}
					</button>
				}
				popoverClassName={styles.menuPopover}
				placement="bottom start"
				isOpen={isOpen}
				onOpenChange={handleOpenChange}
				keepContentMounted
			>
				<div
					className={styles.menuContent}
					data-group-count={menuGroups.length}
				>
					{menuGroups.map((group) => (
						<section
							key={group.name}
							className={styles.menuGroup}
							aria-labelledby={`${id}-${group.name}`}
						>
							<h2
								id={`${id}-${group.name}`}
								className={styles.menuGroupHeading}
							>
								{group.heading}
							</h2>
							{group.items.map((item) => (
								<Link
									key={item.key}
									to={item.to}
									prefetch="intent"
									className={styles.menuItem}
									aria-busy={pendingKey === item.key || undefined}
									onClick={(event) => handleItemClick(event, item.key)}
								>
									{item.image}
									<span
										className="truncate"
										title={group.name === "you" ? item.label : undefined}
									>
										{item.label}
									</span>
									{pendingKey === item.key ? (
										<Spinner className={styles.pendingSpinner} />
									) : null}
								</Link>
							))}
						</section>
					))}
				</div>
			</SendouPopover>
		</div>
	);
}

/** Icons that don't fit wrap onto a cut off second line, and are taken out of the tab order once measured. */
function QuickAccessIcons() {
	const { t } = useTranslation(["common"]);
	const [fittingCount, setFittingCount] = useState(QUICK_ACCESS_PAGES.length);

	return (
		<div
			className={styles.quickAccess}
			data-testid="top-nav-quick-access"
			ref={(row) => {
				if (!row) return;
				const observer = new ResizeObserver(() => {
					const icons = [...row.children] as HTMLElement[];
					const firstLineTop = icons[0]?.offsetTop;
					setFittingCount(
						icons.filter((icon) => icon.offsetTop === firstLineTop).length,
					);
				});
				observer.observe(row);
				return () => observer.disconnect();
			}}
		>
			{QUICK_ACCESS_PAGES.map((page, i) => {
				const pageName = t(`common:pages.${page.name}`);
				const isCutOff = i >= fittingCount;

				return (
					<NavLink
						key={page.url}
						to={`/${page.url}`}
						prefetch="intent"
						className={styles.quickAccessLink}
						title={pageName}
						aria-label={pageName}
						tabIndex={isCutOff ? -1 : undefined}
						aria-hidden={isCutOff ? true : undefined}
					>
						<Image path={navIconUrl(iconOf(page))} alt="" size={ICON_SIZE} />
					</NavLink>
				);
			})}
		</div>
	);
}

interface MenuGroup {
	name: string;
	heading: string;
	items: Array<{
		key: string;
		to: string;
		image: React.ReactNode;
		label: string;
	}>;
}

function iconOf(page: NavPage) {
	return "icon" in page ? page.icon : page.name;
}
