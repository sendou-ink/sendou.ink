import type { JSX } from "@solidjs/web";
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	flush,
	onFlush,
	onSettled,
} from "solid-js";
import { useUser } from "~/features/auth/core/user";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SendouPopover } from "../elements/Popover";
import { Spinner } from "../elements/Spinner";
import { LayoutGrid } from "../icons/lucide";
import {
	NavShortcutImage,
	useNavGroupHeading,
	useNavShortcutLabel,
} from "./NavShortcutImage";
import * as NavShortcuts from "./NavShortcuts";
import styles from "./TopNavMenus.module.css";
import { usePendingNavigation } from "./usePendingNavigation";

type ItemClickHandler = (
	event: MouseEvent & { currentTarget: HTMLAnchorElement },
	key: string,
) => void;

export function TopNavMenus(props: {
	/** the logged in user's teams and organizations, listed in the Menu's You group */
	memberships?: NavShortcuts.Membership[];
	/** e.g. while the side nav drawer is open, whose backdrop would cover the preview (clicking still opens the Menu) */
	hoverPreviewDisabled?: boolean;
}) {
	const user = useUser();
	const groups = createMemo(() =>
		NavShortcuts.groups({
			user: user(),
			memberships: props.memberships ?? [],
		}),
	);
	const quickAccess = createMemo(() =>
		NavShortcuts.quickAccess({
			keys: user()?.preferences?.quickAccess,
			groups: groups(),
		}),
	);

	return (
		<nav class={styles.container} data-testid="top-nav">
			<NavMenu
				groups={groups()}
				hoverPreviewDisabled={props.hoverPreviewDisabled ?? false}
			/>
			<QuickAccessIcons shortcuts={quickAccess()} />
		</nav>
	);
}

function NavMenu(props: {
	groups: NavShortcuts.Group[];
	hoverPreviewDisabled: boolean;
}) {
	const { t } = useTranslation(["front"]);
	const labelOf = useNavShortcutLabel();
	const headingOf = useNavGroupHeading();
	const id = createUniqueId();
	const [isOpen, setIsOpen] = createSignal(false);
	const [isPreviewSuppressed, setIsPreviewSuppressed] = createSignal(false);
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
				<div class={styles.menuContent} data-group-count={props.groups.length}>
					<For each={props.groups} keyed={(group) => group.name}>
						{(group) => (
							<MenuGroup
								id={`${id}-${group().name}`}
								heading={headingOf(group())}
							>
								<For
									each={group().shortcuts}
									keyed={(shortcut) => shortcut.key}
								>
									{(shortcut) => (
										<MenuItem
											shortcut={shortcut()}
											label={labelOf(shortcut())}
											pendingKey={pendingNavigation.pendingKey()}
											onClick={handleItemClick}
										/>
									)}
								</For>
							</MenuGroup>
						)}
					</For>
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
	shortcut: NavShortcuts.Shortcut;
	label: string;
	/** The item whose page is loading, it shows a spinner. */
	pendingKey: string | null;
	onClick: ItemClickHandler;
}) {
	const isPending = () => props.pendingKey === props.shortcut.key;

	return (
		<a
			href={props.shortcut.href}
			class={styles.menuItem}
			aria-busy={isPending() ? "true" : undefined}
			onClick={(event) => props.onClick(event, props.shortcut.key)}
		>
			<NavShortcutImage
				shortcut={props.shortcut}
				class={styles.menuItemImage}
			/>
			<span
				class="truncate"
				// a user made name can be cut off
				title={props.shortcut.type === "page" ? undefined : props.label}
			>
				{props.label}
			</span>
			{isPending() ? <Spinner class={styles.pendingSpinner} /> : null}
		</a>
	);
}

/** Icons that don't fit wrap onto a cut off second line, and are taken out of the tab order once measured. */
function QuickAccessIcons(props: { shortcuts: NavShortcuts.Shortcut[] }) {
	const [fittingCount, setFittingCount] = createSignal(
		Number.POSITIVE_INFINITY,
	);
	let row!: HTMLDivElement;

	const measure = () => {
		const icons = [...row.children] as HTMLElement[];
		const firstLineTop = icons[0]?.offsetTop;
		setFittingCount(
			icons.filter((icon) => icon.offsetTop === firstLineTop).length,
		);
	};

	onSettled(() => {
		const observer = new ResizeObserver(measure);
		observer.observe(row);

		return () => observer.disconnect();
	});

	// the row keeps its size when the user customizes the icons
	createEffect(
		() => props.shortcuts.length,
		(_, previousLength) => {
			if (previousLength !== undefined) measure();
		},
	);

	return (
		<div
			class={styles.quickAccess}
			data-testid="top-nav-quick-access"
			ref={row}
		>
			<For each={props.shortcuts} keyed={(shortcut) => shortcut.key}>
				{(shortcut, i) => (
					<QuickAccessLink
						shortcut={shortcut()}
						isCutOff={i() >= fittingCount()}
					/>
				)}
			</For>
		</div>
	);
}

function QuickAccessLink(props: {
	shortcut: NavShortcuts.Shortcut;
	isCutOff: boolean;
}) {
	const labelOf = useNavShortcutLabel();
	const label = () => labelOf(props.shortcut);

	return (
		<>
			{/* biome-ignore lint/a11y/useAnchorContent: hidden only while cut off from view */}
			<a
				href={props.shortcut.href}
				class={styles.quickAccessLink}
				title={label()}
				aria-label={label()}
				tabindex={props.isCutOff ? -1 : undefined}
				aria-hidden={props.isCutOff ? "true" : undefined}
			>
				<NavShortcutImage shortcut={props.shortcut} />
			</a>
		</>
	);
}
