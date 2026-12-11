// twin-of: TopNavMenus.tsx@7b402f3eb495
import { createSignal, For, flush } from "solid-js";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { navIconUrl } from "~/utils/urls";
import { SendouPopover } from "../elements/Popover";
import { Image } from "../Image";
import { ChevronDown } from "../icons/lucide";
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
	readonly isOpen: boolean;
	/** opened while another menu was open, so it shows already expanded */
	readonly isSwitchedTo: boolean;
	readonly anotherIsOpen: boolean;
	onOpenChange: (open: boolean) => void;
}

export function TopNavMenus() {
	const [openMenu, setOpenMenu] = createSignal<{
		name: string;
		isSwitchedTo: boolean;
	} | null>(null);

	const openStateOf = (name: string): MenuOpenState => ({
		get isOpen() {
			return openMenu()?.name === name;
		},
		get isSwitchedTo() {
			const current = openMenu();
			return current?.name === name && current.isSwitchedTo;
		},
		get anotherIsOpen() {
			const current = openMenu();
			return current !== null && current.name !== name;
		},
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

	// closed by the browser (click outside, Escape) away from the pointer,
	// the menu disappears at once instead of lingering as the hover preview.
	// A close we started (switching menus) is mid-commit and needs none.
	// `beforetoggle` does not bubble, so it is caught on the way down
	const onBeforeToggle = (event: Event) => {
		if (
			(event as ToggleEvent).newState === "closed" &&
			props.openState.isOpen &&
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
					[styles.previewSuppressed]: isPreviewSuppressed(),
					[styles.switchedTo]: props.openState.isSwitchedTo,
				},
			]}
		>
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
				keepContentMounted
			>
				<div class={styles.menuContent}>
					<For each={visibleItems()}>
						{(item) => {
							const pageName = () => t(`common:pages.${item.name}`);

							return (
								<a
									href={`/${item.url}`}
									class={styles.menuItem}
									title={props.openState.isOpen ? undefined : pageName()}
									tabindex={props.openState.isOpen ? undefined : -1}
									onClick={() => {
										props.openState.onOpenChange(false);
										setIsPreviewSuppressed(true);
									}}
								>
									<Image
										path={navIconUrl("icon" in item ? item.icon : item.name)}
										alt=""
										size={MENU_ICON_SIZE}
										class={styles.menuItemIcon}
									/>
									<span class={styles.menuItemLabel}>
										<span class={styles.menuItemLabelText}>{pageName()}</span>
									</span>
								</a>
							);
						}}
					</For>
				</div>
			</SendouPopover>
		</div>
	);
}
