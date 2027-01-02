import type { JSX } from "@solidjs/web";
import {
	createContext,
	createEffect,
	createMemo,
	onCleanup,
	Show,
	useContext,
} from "solid-js";
import { TriangleAlert } from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useHydrated } from "~/hooks/useHydrated";
import { useMainContentWidth } from "~/hooks/useMainContentWidth";
import { useSwipeablePanes } from "~/hooks/useSwipeablePanes";
import { focusMoveForKey, rovingFocusIndex } from "~/utils/roving-focus";
import { whenAttached } from "~/utils/when-attached";
import { ButtonLook } from "./Button";
import styles from "./Tabs.module.css";

type TabsOrientation = "horizontal" | "vertical";

/** Vertical tabs are laid out horizontally below this width, kept in sync with `Tabs.module.css` */
const VERTICAL_TABS_MIN_WIDTH = 720;

/** Reactive fields are getters. */
interface TabsContextValue {
	selectedKey: string | null;
	orientation: TabsOrientation;
	keepPanelsMounted: boolean;
	swipeable: boolean;
	swipeStripProps: ReturnType<typeof useSwipeablePanes>["stripProps"];
	select: (key: string) => void;
	/** Offers a tab as the default selection, the first enabled one rendered wins. */
	claimDefault: (key: () => string | null) => () => void;
	registerTab: (key: string, element: HTMLElement) => () => void;
	moveFocus: (
		fromKey: string,
		direction: "next" | "previous" | "first" | "last",
	) => void;
}

const TabsContext = createContext<TabsContextValue>();

interface SendouTabsProps {
	selectedKey?: string | null;
	defaultSelectedKey?: string;
	onSelectionChange?: (key: string) => void;
	orientation?: TabsOrientation;
	/** Padding above the panels, default true. */
	padded?: boolean;
	/** Hide tabs if only one tab shown, default true. */
	disappearing?: boolean;
	/** Hidden panels stay mounted: shown hidden once hydrated and state kept across switches, making tab switches instant. Default false. */
	keepPanelsMounted?: boolean;
	/** On narrow screens the panels, wrapped in `SendouTabPanels`, are laid out side by side in a strip swiped between, with the tabs following the swipe. Wider, only the selected panel shows as without it. Implies `keepPanelsMounted`. Default false. */
	swipeable?: boolean;
	class?: string;
	children: JSX.Element;
}

/**
 * Renders a set of accessible tabs.
 *
 * @example
 * <SendouTabs>
 *   <SendouTabList>
 *     <SendouTab id="shooter">Shooter</SendouTab>
 *     <SendouTab id="roller">Roller</SendouTab>
 *   </SendouTabList>
 *   <SendouTabPanel id="shooter">
 *     Splattershot, Aerospray, etc.
 *   </SendouTabPanel>
 *   <SendouTabPanel id="roller">
 *     Splat Roller, Dynamo Roller, etc.
 *   </SendouTabPanel>
 * </SendouTabs>
 *
 * @example
 * // swiped between on narrow screens
 * <SendouTabs swipeable>
 *   <SendouTabList>...</SendouTabList>
 *   <SendouTabPanels>
 *     <SendouTabPanel id="shooter">...</SendouTabPanel>
 *     <SendouTabPanel id="roller">...</SendouTabPanel>
 *   </SendouTabPanels>
 * </SendouTabs>
 */
export function SendouTabs(props: SendouTabsProps) {
	// `??` rather than `merge` defaults, as an explicitly passed `undefined` must take the default too
	const padded = () => props.padded ?? true;
	const disappearing = () => props.disappearing ?? true;
	const keepPanelsMounted = () => props.keepPanelsMounted ?? false;
	const swipeable = () => props.swipeable ?? false;
	const orientation = (): TabsOrientation => props.orientation ?? "horizontal";
	const mainWidth = useMainContentWidth();

	const isControlled = () => props.selectedKey !== undefined;
	const [uncontrolledKey, setUncontrolledKey] = createSeededSignal<
		string | null
	>(() => props.defaultSelectedKey ?? null);
	// the first enabled tab is the default, claimed while rendering so the first panel is server rendered
	const defaultClaims: Array<() => string | null> = [];
	const claimedDefault = () => {
		for (const claim of defaultClaims) {
			const key = claim();
			if (key !== null) return key;
		}
		return null;
	};
	const currentKey = () =>
		isControlled()
			? (props.selectedKey ?? null)
			: (uncontrolledKey() ?? claimedDefault());

	const tabElements = new Map<string, HTMLElement>();

	// the layout switches in CSS so the server render is right already, this only follows it for keyboard and a11y
	const effectiveOrientation = (): TabsOrientation =>
		orientation() === "vertical" &&
		mainWidth() > 0 &&
		mainWidth() < VERTICAL_TABS_MIN_WIDTH
			? "horizontal"
			: orientation();

	const selectWithoutScrolling = (key: string) => {
		if (!isControlled()) {
			setUncontrolledKey(key);
		}
		props.onSelectionChange?.(key);
	};

	const swipeablePanes = useSwipeablePanes({
		selectedKey: currentKey,
		onSelectionChange: selectWithoutScrolling,
	});

	const select = (key: string) => {
		if (swipeable()) {
			swipeablePanes.scrollToPane(key);
		} else {
			selectWithoutScrolling(key);
		}
	};

	const orderedKeys = () =>
		[...tabElements.entries()]
			.sort(([, a], [, b]) =>
				a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
					? -1
					: 1,
			)
			.map(([key]) => key);

	const context: TabsContextValue = {
		get selectedKey() {
			return currentKey();
		},
		get orientation() {
			return effectiveOrientation();
		},
		get keepPanelsMounted() {
			return keepPanelsMounted() || swipeable();
		},
		get swipeable() {
			return swipeable();
		},
		swipeStripProps: swipeablePanes.stripProps,
		select,
		claimDefault: (claim) => {
			defaultClaims.push(claim);
			return () => {
				const index = defaultClaims.indexOf(claim);
				if (index !== -1) defaultClaims.splice(index, 1);
			};
		},
		registerTab: (key, element) => {
			tabElements.set(key, element);
			return () => {
				tabElements.delete(key);
			};
		},
		moveFocus: (fromKey, direction) => {
			const keys = orderedKeys();
			if (keys.length === 0) return;

			const targetKey =
				keys[
					rovingFocusIndex(direction, keys.indexOf(fromKey), keys.length, {
						wrap: true,
					})
				];
			tabElements.get(targetKey)?.focus();
			select(targetKey);
		},
	};

	const tabs = () => (
		<div
			ref={(element) => {
				if (swipeable()) swipeablePanes.layoutRef(element);
			}}
			class={[
				props.class,
				styles.root,
				{
					[styles.swipeable]: swipeable(),
					[styles.padded]: padded(),
					[styles.disappearing]: disappearing(),
					[styles.vertical]: orientation() === "vertical",
				},
			]}
		>
			{props.children}
		</div>
	);

	return (
		<TabsContext value={context}>
			{orientation() === "vertical" ? (
				<div class={styles.verticalContainer}>{tabs()}</div>
			) : (
				tabs()
			)}
		</TabsContext>
	);
}

interface SendouTabProps {
	id: string;
	icon?: JSX.Element;
	number?: number;
	/** warning-colored alert icon on the tab */
	alert?: boolean;
	isDisabled?: boolean;
	href?: string;
	routerOptions?: { preventScrollReset?: boolean };
	"data-testid"?: string;
	children?: JSX.Element;
}

export function SendouTab(props: SendouTabProps) {
	const tabs = useContext(TabsContext);
	let element: HTMLElement | undefined;

	onCleanup(tabs.claimDefault(() => (props.isDisabled ? null : props.id)));

	createEffect(
		() => (props.isDisabled ? null : props.id),
		(id) => {
			if (!element || id === null) return;
			return tabs.registerTab(id, element);
		},
	);

	const selected = () => tabs.selectedKey === props.id;

	const onKeyDown = (event: KeyboardEvent) => {
		const move = focusMoveForKey(event.key, tabs.orientation);
		if (!move) return;

		event.preventDefault();
		tabs.moveFocus(props.id, move);
	};

	const sharedProps = {
		role: "tab" as const,
		get id() {
			return `tab-${props.id}`;
		},
		get "aria-selected"() {
			return selected() ? ("true" as const) : ("false" as const);
		},
		get "aria-controls"() {
			return `tabpanel-${props.id}`;
		},
		get "aria-disabled"() {
			return props.isDisabled ? ("true" as const) : undefined;
		},
		get tabindex() {
			return selected() ? 0 : -1;
		},
		get "data-selected"() {
			return selected() ? "true" : undefined;
		},
		get "data-testid"() {
			return props["data-testid"];
		},
		class: styles.tabContainer,
		onKeyDown,
	};

	const content = () => (
		<ButtonLook class={styles.tabButton}>
			{props.icon}
			{props.children}
			{typeof props.number === "number" && props.number !== 0 ? (
				<span class={styles.tabNumber}>{props.number}</span>
			) : null}
			{props.alert ? <TriangleAlert class={styles.tabAlert} /> : null}
		</ButtonLook>
	);

	return (
		<Show
			when={props.href && !props.isDisabled ? props.href : undefined}
			fallback={
				// biome-ignore lint/a11y/noStaticElementInteractions: role=tab with roving-focus keyboard handling
				<div
					ref={(div) => {
						element = div;
					}}
					{...sharedProps}
					onClick={() => {
						if (!props.isDisabled) tabs.select(props.id);
					}}
				>
					{content()}
				</div>
			}
		>
			{(href) => (
				<a
					href={href()}
					noscroll={props.routerOptions?.preventScrollReset ? "" : undefined}
					ref={(anchor) => {
						element = anchor;
					}}
					{...sharedProps}
					onClick={() => tabs.select(props.id)}
				>
					{content()}
				</a>
			)}
		</Show>
	);
}

interface SendouTabListProps {
	sticky?: boolean;
	/** tabs share 100% width equally */
	fullWidth?: boolean;
	/** Controls shown at the end of the tab row, outside the tablist itself (horizontal orientation only). */
	actions?: JSX.Element;
	/** Shown below the tabs, outside the tablist itself (vertical orientation only). */
	footer?: JSX.Element;
	"aria-label"?: string;
	class?: string;
	children: JSX.Element;
}

/** Names the group of tabs below it, shown in vertical orientation only. */
export function SendouTabHeading(props: { children: JSX.Element }) {
	return (
		<div class={styles.tabHeading} role="presentation">
			{props.children}
		</div>
	);
}

export function SendouTabList(props: SendouTabListProps) {
	const tabs = useContext(TabsContext);
	let container: HTMLDivElement | undefined;
	// read once: every read of a JSX prop creates its elements anew
	const actions = createMemo(() => props.actions);
	const footer = createMemo(() => props.footer);

	createEffect(
		() => ({ selectedKey: tabs.selectedKey, orientation: tabs.orientation }),
		({ orientation }) => {
			if (!container || orientation === "vertical") return;
			const list = container;

			return whenAttached(
				() => list,
				() => {
					const selectedTab = list.querySelector<HTMLElement>(
						'[role="tab"][aria-selected="true"]',
					);
					if (selectedTab) scrollTabIntoView(list, selectedTab);
				},
			);
		},
	);

	const tabList = () => (
		<div ref={container} class={[styles.tabListContainer, props.class]}>
			<div
				class={[
					styles.tabList,
					{
						[styles.sticky]: props.sticky,
						[styles.fullWidth]: props.fullWidth,
					},
				]}
				role="tablist"
				aria-label={props["aria-label"]}
				aria-orientation={tabs.orientation}
			>
				{props.children}
			</div>
			{footer() ? <div class={styles.tabListFooter}>{footer()}</div> : null}
		</div>
	);

	return (
		<Show
			when={actions() && tabs.orientation !== "vertical"}
			fallback={tabList()}
		>
			<div class={styles.tabListRow}>
				{tabList()}
				<div class={styles.tabListActions}>{actions()}</div>
			</div>
		</Show>
	);
}

function scrollTabIntoView(container: HTMLElement, tab: HTMLElement) {
	const containerRect = container.getBoundingClientRect();
	const tabRect = tab.getBoundingClientRect();

	if (tabRect.left < containerRect.left) {
		container.scrollLeft -= containerRect.left - tabRect.left;
	} else if (tabRect.right > containerRect.right) {
		container.scrollLeft += tabRect.right - containerRect.right;
	}
}

/** Holds the panels of `swipeable` tabs, the strip swiped between; renders its children as they are otherwise. */
export function SendouTabPanels(props: { children: JSX.Element }) {
	const tabs = useContext(TabsContext);

	return (
		<Show when={tabs.swipeable} fallback={props.children}>
			<div {...tabs.swipeStripProps} class={styles.swipeStrip}>
				{props.children}
			</div>
		</Show>
	);
}

interface SendouTabPanelProps {
	id: string;
	class?: string;
	children?: JSX.Element;
}

export function SendouTabPanel(props: SendouTabPanelProps) {
	const tabs = useContext(TabsContext);
	const hydrated = useHydrated();

	const selected = () => tabs.selectedKey === props.id;
	// a hidden panel is left out of the server render and shown hidden once hydrated,
	// as the server can't know where the strip is scrolled to
	const isVisible = () => selected() || (tabs.swipeable && hydrated());
	const isMounted = () => selected() || (tabs.keepPanelsMounted && hydrated());
	const isHidden = () => tabs.keepPanelsMounted && !isVisible();

	return (
		<Show when={isMounted()}>
			<div
				class={[
					props.class,
					styles.tabPanel,
					{ [styles.swipePane]: tabs.swipeable },
				]}
				role="tabpanel"
				id={`tabpanel-${props.id}`}
				aria-labelledby={`tab-${props.id}`}
				data-pane={tabs.swipeable ? props.id : undefined}
				data-selected={selected() ? "true" : undefined}
				inert={tabs.swipeable && !selected()}
				style={isHidden() ? "display: none !important;" : undefined}
			>
				{props.children}
			</div>
		</Show>
	);
}
