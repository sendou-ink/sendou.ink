import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createEffect,
	createSignal,
	createUniqueId,
	flush,
} from "solid-js";
import { useHydrated } from "~/hooks/useHydrated";
import styles from "./Popover.module.css";
import {
	createTrigger,
	type TriggerAttributes,
	TriggerContext,
} from "./Trigger";
import { type FloatingPlacement, useFloatingLayer } from "./useFloatingLayer";
import { useScrollIntoView } from "./useScrollIntoView";

export type PopoverPlacement = FloatingPlacement;

/**
 * `toggle` does not bubble natively, but an overlay nested inside another (a select in a popover,
 * a menu in a dialog) must still never open and close its ancestor along with itself.
 */
export function isOwnToggle(event: Event) {
	return event.target === event.currentTarget;
}

/**
 * Attributes making the trigger open the popover natively once hydrated (getters, spread them).
 * `form=""` detaches the trigger from a surrounding form, as Safari before 18.2 ignores
 * `popovertarget` on a button that has a form owner.
 */
export function usePopoverTriggerPropsOnceHydrated(
	popoverId: string,
): Pick<TriggerAttributes, "popovertarget" | "form"> {
	const hydrated = useHydrated();

	return {
		get popovertarget() {
			return hydrated() ? popoverId : undefined;
		},
		get form() {
			return hydrated() ? "" : undefined;
		},
	};
}

/**
 * Shows a popover once `open()` is committed, so content mounted only while open is in the popover's
 * first painted frame instead of appearing a frame after it. Returns the `beforetoggle` handler for the
 * popover: the browser's own open (the trigger's `popovertarget`) is cancelled there and redone
 * through `onOpen` in the next frame, still before it paints, as a popover cannot be shown from inside
 * the show operation being cancelled. Call it before `useFloatingLayer` so the popover is showing by
 * the time that measures it.
 */
export function useShowPopoverOnOpen(options: {
	popover: () => HTMLElement | undefined;
	open: Accessor<boolean>;
	onOpen: () => void;
}) {
	let showing = false;

	createEffect(options.open, (open) => {
		const popover = options.popover();
		if (!open || !popover || popover.matches(":popover-open")) return;
		showing = true;
		popover.showPopover();
		showing = false;
	});

	return (event: ToggleEvent) => {
		if (!isOwnToggle(event) || event.newState !== "open" || showing) {
			return;
		}
		event.preventDefault();
		requestAnimationFrame(() => {
			options.onOpen();
			flush();
		});
	};
}

/**
 * Whether a focusout moved focus to an element outside all of `containers`,
 * so an overlay tabbed out of can close. Focus lost to nowhere (a click on a
 * non-focusable spot) does not count: native light dismiss covers pointers.
 */
export function focusLeftTo(
	event: FocusEvent,
	containers: Array<Element | null | undefined>,
) {
	const next = event.relatedTarget;
	if (!(next instanceof Node)) return false;
	return !containers.some((container) => container?.contains(next));
}

/**
 * Popover opened by `trigger` (a SendouButton); controlled or uncontrolled. Renders through the
 * native popover API, placed next to the trigger by `useFloatingLayer`.
 *
 * Opening focuses the popover, or the element inside it marked with `data-autofocus`.
 *
 * `keepContentMounted` renders the content while closed too, for a popover whose
 * `popoverClassName` shows its closed state (the top nav's hover preview).
 */
export function SendouPopover(props: {
	children: JSX.Element;
	trigger: JSX.Element;
	/** Lands on the `[popover]` element itself: set any `display` under `:popover-open` (see overlays.mdx) */
	popoverClassName?: string;
	placement?: PopoverPlacement;
	onOpenChange?: (isOpen: boolean) => void;
	isOpen?: boolean;
	keepContentMounted?: boolean;
}) {
	const popoverId = `${createUniqueId()}-popover`;
	const hydratedTriggerAttributes =
		usePopoverTriggerPropsOnceHydrated(popoverId);

	const isControlled = () => props.isOpen !== undefined;
	const [uncontrolledOpen, setUncontrolledOpen] = createSignal(false);
	const open = () =>
		isControlled() ? Boolean(props.isOpen) : uncontrolledOpen();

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
			"aria-haspopup": "dialog",
		},
		fallbackElement: anchor,
	});

	const setOpen = (next: boolean) => {
		if (!isControlled()) {
			setUncontrolledOpen(next);
		}
		props.onOpenChange?.(next);
	};

	createEffect(open, (isOpen) => {
		if (!isOpen && popover?.matches(":popover-open")) {
			popover.hidePopover();
		}
	});

	const onBeforeToggle = useShowPopoverOnOpen({
		popover: () => popover,
		open,
		onOpen: () => setOpen(true),
	});
	useScrollIntoView(open, anchor);
	useFloatingLayer({
		isOpen: open,
		floating: () => popover,
		getAnchor: anchor,
		placement: () => props.placement,
	});

	const onToggle = (event: ToggleEvent) => {
		if (!isOwnToggle(event)) return;

		const next = event.newState === "open";
		if (next !== open()) {
			setOpen(next);
		}
		if (next) {
			const autoFocusTarget =
				popover?.querySelector<HTMLElement>("[data-autofocus]");
			(autoFocusTarget ?? popover)?.focus();
		}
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
			<div
				ref={popover}
				id={popoverId}
				popover="auto"
				class={[styles.content, props.popoverClassName]}
				role="dialog"
				tabindex={-1}
				onBeforeToggle={onBeforeToggle}
				onToggle={onToggle}
				onFocusOut={onBlur}
			>
				<TriggerContext value={null}>
					{open() || props.keepContentMounted ? props.children : null}
				</TriggerContext>
			</div>
		</>
	);
}

/**
 * Controlled popover anchored to a trigger rendered outside of it. Prefer `SendouPopover` when the
 * trigger can be passed in. `triggerRef` returns the trigger element.
 */
export function SendouAnchoredPopover(props: {
	children: JSX.Element;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	triggerRef: () => HTMLElement | null | undefined;
	placement?: PopoverPlacement;
	/** Lands on the `[popover]` element itself, like `SendouPopover`'s */
	popoverClassName?: string;
	"aria-label"?: string;
}) {
	let popover: HTMLDivElement | undefined;
	const isOpen = () => props.isOpen;
	const anchor = () => props.triggerRef() ?? null;

	// before the positioning effect, so the content is placed by its first paint
	createEffect(isOpen, (open) => {
		if (!popover) return;

		if (open) {
			if (!popover.matches(":popover-open")) {
				popover.showPopover();
			}
		} else if (popover.matches(":popover-open")) {
			popover.hidePopover();
		}
	});

	useScrollIntoView(isOpen, anchor);
	useFloatingLayer({
		isOpen,
		floating: () => popover,
		getAnchor: anchor,
		placement: () => props.placement,
	});

	const onToggle = (event: ToggleEvent) => {
		if (!isOwnToggle(event)) return;

		const next = event.newState === "open";
		if (next !== props.isOpen) {
			props.onOpenChange(next);
		}
		if (next) {
			const autoFocusTarget =
				popover?.querySelector<HTMLElement>("[data-autofocus]");
			(autoFocusTarget ?? popover)?.focus();
		}
	};

	return (
		<div
			ref={popover}
			popover="auto"
			class={[styles.content, props.popoverClassName]}
			role="dialog"
			tabindex={-1}
			aria-label={props["aria-label"]}
			onToggle={onToggle}
		>
			<TriggerContext value={null}>
				{props.isOpen ? props.children : null}
			</TriggerContext>
		</div>
	);
}
