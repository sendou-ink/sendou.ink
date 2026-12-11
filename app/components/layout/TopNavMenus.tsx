import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { type PointerEvent, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import { navIconUrl } from "~/utils/urls";
import { SendouPopover } from "../elements/Popover";
import { Image } from "../Image";
import styles from "./TopNavMenus.module.css";

const MENU_ICON_SIZE = 24;

const NAV_CATEGORIES = [
	{
		name: "play",
		items: [
			{ name: "sendouq", url: "q" },
			{ name: "scrims", url: "scrims" },
			{ name: "lobbies", url: "lobbies" },
			{ name: "lfg", url: "lfg" },
			{ name: "calendar", url: "calendar" },
			{ name: "leaderboards", url: "leaderboards" },
			...(Config.showLutiNavItem
				? [{ name: "luti" as const, url: "luti" as const }]
				: []),
		],
	},
	{
		name: "tools",
		items: [
			{ name: "analyzer", url: "analyzer" },
			{ name: "comp-analyzer", url: "comp-analyzer" },
			{ name: "object-damage-calculator", url: "object-damage-calculator" },
			{ name: "plans", url: "plans" },
			{ name: "maps", url: "maps" },
			{ name: "tier-list-maker", url: "tier-list-maker" },
			{ name: "xsearch", url: "xsearch" },
			{ name: "scanner", url: "scanner" },
			{
				name: "admin",
				url: "admin",
				icon: "settings" as const,
				staffOnly: true as const,
			},
		],
	},
	{
		name: "community",
		items: [
			{ name: "builds", url: "builds" },
			{ name: "art", url: "art" },
			{ name: "articles", url: "a" },
			{ name: "vods", url: "vods" },
			{ name: "trophies", url: "trophies" },
			{ name: "links", url: "links" },
			{ name: "plus", url: "plus/suggestions" },
		],
	},
] as const;

interface MenuOpenState {
	isOpen: boolean;
	/** opened while another menu was open, so it shows already expanded */
	isSwitchedTo: boolean;
	anotherIsOpen: boolean;
	onOpenChange: (open: boolean) => void;
}

export function TopNavMenus() {
	const [openMenu, setOpenMenu] = useState<{
		name: string;
		isSwitchedTo: boolean;
	} | null>(null);

	const openStateOf = (name: string): MenuOpenState => ({
		isOpen: openMenu?.name === name,
		isSwitchedTo: openMenu?.name === name && openMenu.isSwitchedTo,
		anotherIsOpen: openMenu !== null && openMenu.name !== name,
		onOpenChange: (open) =>
			setOpenMenu((current) => {
				if (open) {
					if (current?.name === name) return current;
					return { name, isSwitchedTo: current !== null };
				}
				return current?.name === name ? null : current;
			}),
	});

	return (
		<nav className={styles.container}>
			{NAV_CATEGORIES.map((category) => (
				<CategoryMenu
					key={category.name}
					category={category}
					openState={openStateOf(category.name)}
				/>
			))}
		</nav>
	);
}

function takeOverOnHover(openState: MenuOpenState, event: PointerEvent) {
	if (openState.anotherIsOpen && event.pointerType !== "touch") {
		openState.onOpenChange(true);
	}
}

function CategoryMenu({
	category,
	openState,
}: {
	category: (typeof NAV_CATEGORIES)[number];
	openState: MenuOpenState;
}) {
	const { t } = useTranslation(["common", "front"]);
	const [isPreviewSuppressed, setIsPreviewSuppressed] = useState(false);
	const user = useUser();
	const isStaff = user?.roles.includes("STAFF") ?? false;
	const showStaffOnly = isStaff || process.env.NODE_ENV === "development";

	const visibleItems = category.items.filter((item) => {
		if ("staffOnly" in item && !showStaffOnly) return false;
		return true;
	});

	return (
		<div
			className={clsx(styles.menuWrapper, {
				[styles.previewSuppressed]: isPreviewSuppressed,
				[styles.switchedTo]: openState.isSwitchedTo,
			})}
			onBeforeToggle={(event) => {
				// closed by the browser (click outside, Escape) away from the pointer,
				// the menu disappears at once instead of lingering as the hover preview.
				// A close React started (switching menus) is mid-commit and needs none
				if (
					event.newState === "closed" &&
					openState.isOpen &&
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
						onPointerEnter={(event) => {
							setIsPreviewSuppressed(false);
							takeOverOnHover(openState, event);
						}}
					>
						{t(`front:nav.${category.name}`)}
						<ChevronDown className={styles.menuButtonChevron} />
					</button>
				}
				popoverClassName={styles.menuPopover}
				placement="bottom start"
				isOpen={openState.isOpen}
				onOpenChange={openState.onOpenChange}
				keepContentMounted
			>
				<div className={styles.menuContent}>
					{visibleItems.map((item) => {
						const pageName = t(`common:pages.${item.name}`);

						return (
							<Link
								key={item.url}
								to={`/${item.url}`}
								prefetch="intent"
								className={styles.menuItem}
								title={openState.isOpen ? undefined : pageName}
								tabIndex={openState.isOpen ? undefined : -1}
								onClick={() => {
									openState.onOpenChange(false);
									setIsPreviewSuppressed(true);
								}}
							>
								<Image
									path={navIconUrl("icon" in item ? item.icon : item.name)}
									alt=""
									size={MENU_ICON_SIZE}
									className={styles.menuItemIcon}
								/>
								<span className={styles.menuItemLabel}>
									<span className={styles.menuItemLabelText}>{pageName}</span>
								</span>
							</Link>
						);
					})}
				</div>
			</SendouPopover>
		</div>
	);
}
