// twin-of: TopNavMenus.tsx@043b95e1214c
import { createSignal, For } from "solid-js";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { navIconUrl } from "~/utils/urls";
import { SendouPopover } from "../elements/Popover";
import { Image } from "../Image";
import { ChevronDown } from "../icons/lucide";
import styles from "./TopNavMenus.module.css";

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
	readonly isOpen: boolean;
	readonly anotherIsOpen: boolean;
	onOpenChange: (open: boolean) => void;
}

export function TopNavMenus() {
	const [openMenu, setOpenMenu] = createSignal<string | null>(null);

	const openStateOf = (name: string): MenuOpenState => ({
		get isOpen() {
			return openMenu() === name;
		},
		get anotherIsOpen() {
			return openMenu() !== null && openMenu() !== name;
		},
		onOpenChange: (open) =>
			setOpenMenu((current) => {
				if (open) return name;
				return current === name ? null : current;
			}),
	});

	return (
		<nav class={styles.container}>
			{NAV_CATEGORIES.map((category) => (
				<CategoryMenu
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

function CategoryMenu(props: {
	category: (typeof NAV_CATEGORIES)[number];
	openState: MenuOpenState;
}) {
	const { t } = useTranslation(["common", "front"]);
	const [isPreviewSuppressed, setIsPreviewSuppressed] = createSignal(false);
	const user = useUser();
	const isStaff = () => user()?.roles.includes("STAFF") ?? false;
	const showStaffOnly = () =>
		isStaff() || process.env.NODE_ENV === "development";

	const visibleItems = () =>
		props.category.items.filter((item) => {
			if ("staffOnly" in item && !showStaffOnly()) return false;
			return true;
		});

	return (
		<div class={styles.menuWrapper}>
			<SendouPopover
				trigger={
					<button
						type="button"
						class={styles.menuButton}
						onPointerEnter={(event) => {
							setIsPreviewSuppressed(false);
							takeOverOnHover(props.openState, event);
						}}
					>
						{t(`front:nav.${props.category.name}`)}
						<ChevronDown class={styles.menuButtonChevron} />
					</button>
				}
				popoverClassName={styles.menuPopover}
				placement="bottom start"
				isOpen={props.openState.isOpen}
				onOpenChange={props.openState.onOpenChange}
			>
				<div class={styles.menuContent}>
					<For each={visibleItems()}>
						{(item) => (
							<a
								href={`/${item.url}`}
								class={styles.menuItem}
								onClick={() => {
									props.openState.onOpenChange(false);
									setIsPreviewSuppressed(true);
								}}
							>
								<Image
									path={navIconUrl("icon" in item ? item.icon : item.name)}
									alt=""
									size={20}
									class={styles.menuItemIcon}
								/>
								{t(`common:pages.${item.name}`)}
							</a>
						)}
					</For>
				</div>
			</SendouPopover>
			{!props.openState.isOpen && !isPreviewSuppressed() ? (
				<div class={styles.preview}>
					<For each={visibleItems()}>
						{(item) => (
							<a
								href={`/${item.url}`}
								class={styles.previewIcon}
								title={t(`common:pages.${item.name}`)}
								aria-label={t(`common:pages.${item.name}`)}
								tabindex={-1}
								onClick={() => setIsPreviewSuppressed(true)}
							>
								<Image
									path={navIconUrl("icon" in item ? item.icon : item.name)}
									alt=""
									size={20}
								/>
							</a>
						)}
					</For>
				</div>
			) : null}
		</div>
	);
}
