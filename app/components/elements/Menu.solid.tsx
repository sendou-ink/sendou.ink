// twin-of: Menu.tsx@b288e9f5e82a
import type { JSX } from "@solidjs/web";
import {
	children,
	createContext,
	createSignal,
	createUniqueId,
	For,
	onSettled,
	Show,
	useContext,
} from "solid-js";
import {
	type FocusMove,
	focusMoveForKey,
	rovingFocusIndex,
} from "~/utils/roving-focus";
import { Image } from "../Image";
import styles from "./Menu.module.css";
import {
	focusLeftTo,
	isOwnToggle,
	usePopoverTriggerPropsOnceHydrated,
	useShowPopoverOnOpen,
} from "./Popover";
import { createTrigger, TriggerContext } from "./Trigger.solid";
import { useFloatingLayer } from "./useFloatingLayer";

type MenuPlacement = "bottom start" | "bottom end" | "bottom right";

interface SendouMenuProps {
	trigger: JSX.Element;
	scrolling?: boolean;
	opensLeft?: boolean;
	children: JSX.Element;
	popoverClassName?: string;
	placement?: MenuPlacement;
}

const MenuContext = createContext<{ close: () => void }>({
	close: () => {},
});

export function SendouMenu(props: SendouMenuProps) {
	const popoverId = `${createUniqueId()}-menu`;
	const hydratedTriggerAttributes =
		usePopoverTriggerPropsOnceHydrated(popoverId);

	const [open, setOpen] = createSignal(false);
	let popover: HTMLDivElement | undefined;
	let triggerContainer: HTMLSpanElement | undefined;
	const anchor = () => triggerContainer?.firstElementChild ?? null;

	const trigger = createTrigger({
		attributes: {
			get popovertarget() {
				return hydratedTriggerAttributes.popovertarget;
			},
			get form() {
				return hydratedTriggerAttributes.form;
			},
			get "aria-expanded"() {
				return open() ? "true" : "false";
			},
			"aria-haspopup": "menu",
		},
		fallbackElement: anchor,
	});

	const onBeforeToggle = useShowPopoverOnOpen({
		popover: () => popover,
		open,
		onOpen: () => setOpen(true),
	});

	useFloatingLayer({
		isOpen: open,
		floating: () => popover,
		getAnchor: anchor,
		placement: () =>
			props.opensLeft || (props.placement && props.placement !== "bottom start")
				? "bottom end"
				: "bottom start",
	});

	const onToggle = (event: ToggleEvent) => {
		if (!isOwnToggle(event)) return;

		const next = event.newState === "open";
		if (next) {
			popover?.focus();
		}
		if (next !== open()) {
			setOpen(next);
		}
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape") {
			event.preventDefault();
			popover?.hidePopover();
			return;
		}
		const move = focusMoveForKey(event.key);
		if (!move) return;
		event.preventDefault();
		focusItem(popover, move);
	};

	const onBlur = (event: FocusEvent) => {
		if (open() && focusLeftTo(event, [triggerContainer, popover])) {
			popover?.hidePopover();
		}
	};

	return (
		<>
			<span
				ref={triggerContainer}
				class={styles.triggerContainer}
				onFocusOut={onBlur}
			>
				<TriggerContext value={trigger}>{props.trigger}</TriggerContext>
			</span>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: keydown steers the menu items inside */}
			<div
				ref={popover}
				id={popoverId}
				popover="auto"
				tabindex={-1}
				class={[
					styles.popover,
					props.popoverClassName,
					{ [styles.scrolling]: props.scrolling },
				]}
				onBeforeToggle={onBeforeToggle}
				onToggle={onToggle}
				onKeyDown={onKeyDown}
				onFocusOut={onBlur}
			>
				<div class={styles.itemsContainer} role="menu">
					{open() ? (
						<TriggerContext value={null}>
							<MenuContext value={{ close: () => popover?.hidePopover() }}>
								{props.children}
							</MenuContext>
						</TriggerContext>
					) : null}
				</div>
			</div>
		</>
	);
}

interface SendouContextMenuProps {
	/** Where the menu opens, in viewport pixels. */
	clientPoint: { x: number; y: number };
	onClose: () => void;
	children: JSX.Element;
	"aria-label"?: string;
	"data-testid"?: string;
}

/**
 * A menu opened at a point of the page instead of by a trigger, e.g. by a right click. Shown
 * while rendered: the parent renders it to open it and stops rendering it on `onClose`, called
 * when an item is picked, on Escape, on a press anywhere outside it and when focus leaves it.
 */
export function SendouContextMenu(props: SendouContextMenuProps) {
	return (
		<For each={[`${props.clientPoint.x},${props.clientPoint.y}`]}>
			{() => <ContextMenuAtPoint {...props} />}
		</For>
	);
}

function ContextMenuAtPoint(props: SendouContextMenuProps) {
	let popover: HTMLDivElement | undefined;
	let anchor: HTMLSpanElement | undefined;

	onSettled(() => {
		const element = popover;
		if (!element) return;

		element.showPopover();
		element.focus();

		const closeOnPressOutside = (event: PointerEvent) => {
			if (event.target instanceof Node && element.contains(event.target)) {
				return;
			}
			props.onClose();
		};
		const close = () => props.onClose();
		document.addEventListener("pointerdown", closeOnPressOutside, true);
		window.addEventListener("blur", close);

		return () => {
			document.removeEventListener("pointerdown", closeOnPressOutside, true);
			window.removeEventListener("blur", close);
			if (element.matches(":popover-open")) element.hidePopover();
		};
	});

	useFloatingLayer({
		isOpen: () => true,
		floating: () => popover,
		getAnchor: () => anchor ?? null,
		placement: () => "bottom start",
	});

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape") {
			event.preventDefault();
			props.onClose();
			return;
		}
		const move = focusMoveForKey(event.key);
		if (!move) return;
		event.preventDefault();
		focusItem(popover, move);
	};

	const onBlur = (event: FocusEvent) => {
		if (focusLeftTo(event, [popover])) props.onClose();
	};

	return (
		<>
			<span
				ref={anchor}
				class={styles.contextMenuAnchor}
				style={{
					left: `${props.clientPoint.x}px`,
					top: `${props.clientPoint.y}px`,
				}}
			/>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: keydown steers the menu items inside */}
			<div
				ref={popover}
				popover="manual"
				tabindex={-1}
				class={[styles.popover, styles.contextMenu]}
				onKeyDown={onKeyDown}
				onFocusOut={onBlur}
				data-testid={props["data-testid"]}
			>
				<div
					class={styles.itemsContainer}
					role="menu"
					aria-label={props["aria-label"]}
				>
					<MenuContext value={{ close: () => props.onClose() }}>
						{props.children}
					</MenuContext>
				</div>
			</div>
		</>
	);
}

function focusItem(popover: HTMLElement | undefined, move: FocusMove) {
	const elements = [
		...(popover?.querySelectorAll<HTMLElement>(
			'[role="menuitem"]:not([aria-disabled="true"])',
		) ?? []),
	];
	if (elements.length === 0) return;

	const activeIndex = elements.indexOf(document.activeElement as HTMLElement);
	elements[
		rovingFocusIndex(move, activeIndex, elements.length, { wrap: true })
	].focus();
}

export interface SendouMenuItemProps {
	id?: string;
	children: JSX.Element;
	onAction?: () => void;
	href?: string;
	target?: string;
	rel?: string;
	icon?: JSX.Element;
	imagePath?: string;
	isActive?: boolean;
	isDestructive?: boolean;
	isDisabled?: boolean;
	"data-testid"?: string;
}

export function SendouMenuSection(props: {
	children: JSX.Element;
	headerText?: JSX.Element;
	headerClassName?: string;
}) {
	const headerText = children(() => props.headerText);

	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset would carry form semantics this menu group does not have
		<div role="group">
			{headerText() ? (
				<div class={[styles.menuHeader, props.headerClassName]}>
					{headerText()}
				</div>
			) : null}
			{props.children}
		</div>
	);
}

export function SendouMenuItem(props: SendouMenuItemProps) {
	const menu = useContext(MenuContext);

	const className = () => [
		styles.item,
		{
			[styles.itemDisabled]: props.isDisabled,
			[styles.itemActive]: props.isActive,
			[styles.itemDestructive]: props.isDestructive,
		},
	];

	const icon = children(() => props.icon);
	const content = () => (
		<>
			{icon() ? <span class={styles.itemIcon}>{icon()}</span> : null}
			{props.imagePath ? (
				<Image
					path={props.imagePath}
					alt=""
					width={20}
					height={20}
					class={styles.itemImg}
				/>
			) : null}
			{props.children}
		</>
	);

	const act = (event: MouseEvent) => {
		if (props.isDisabled) {
			event.preventDefault();
			return;
		}
		menu.close();
		props.onAction?.();
	};

	return (
		<Show
			when={props.href}
			fallback={
				<button
					type="button"
					id={props.id}
					role="menuitem"
					tabindex={-1}
					class={className()}
					aria-disabled={props.isDisabled ? "true" : undefined}
					data-testid={props["data-testid"]}
					onClick={act}
				>
					{content()}
				</button>
			}
		>
			{(href) => (
				<a
					href={href()}
					id={props.id}
					role="menuitem"
					tabindex={-1}
					class={className()}
					target={props.target}
					rel={props.rel}
					aria-disabled={props.isDisabled ? "true" : undefined}
					data-testid={props["data-testid"]}
					onClick={act}
				>
					{content()}
				</a>
			)}
		</Show>
	);
}
