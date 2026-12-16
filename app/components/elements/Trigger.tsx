/**
 * The Solid stand-in for an overlay (popover, menu, dialog) cloning its trigger element with extra props:
 * the overlay provides them through {@link TriggerContext} around its `trigger`, and the trigger's root
 * element spreads them. `SendouButton` and `LinkButton` do so themselves; any other element used as a
 * trigger reads them through {@link WithTriggerProps}. A trigger that reads none still gets them on the
 * client (not in the server HTML) through the overlay's fallback element.
 */
import type { JSX } from "@solidjs/web";
import { createContext, createEffect, onSettled, useContext } from "solid-js";

/** Attributes an overlay adds to its trigger; dynamic ones are getters, so spread the object as is. */
export interface TriggerAttributes {
	popovertarget?: string;
	form?: string;
	commandfor?: string;
	command?: string;
	"aria-haspopup"?: "dialog" | "menu" | "listbox";
	"aria-expanded"?: "true" | "false";
}

export interface Trigger {
	attributes: TriggerAttributes;
	/** Runs after the trigger's own click handler. */
	onClick?: (event: MouseEvent) => void;
	/** Marks the element as the one that took the props. */
	ref: (element: HTMLElement) => void;
}

/** Spreadable props of a trigger: its attributes, `onClick` and `ref`. */
export type TriggerProps = TriggerAttributes & {
	onClick?: (event: MouseEvent) => void;
	ref?: (element: HTMLElement) => void;
};

/** The trigger of the closest overlay, `null` everywhere else (also inside the trigger itself). */
export const TriggerContext = createContext<Trigger | null>(null);

/** The props the surrounding overlay asks its trigger to take, `null` when not a trigger. */
export function useTrigger() {
	return useContext(TriggerContext);
}

/**
 * Renders a plain element as an overlay's trigger: `children` gets the props to spread on it.
 *
 * @example
 * <SendouPopover trigger={<WithTriggerProps>{(trigger) => <button type="button" {...trigger}>?</button>}</WithTriggerProps>}>
 */
export function WithTriggerProps(props: {
	children: (triggerProps: TriggerProps) => JSX.Element;
}) {
	const trigger = useTrigger();
	const triggerProps: TriggerProps = trigger
		? Object.defineProperties(
				{ onClick: trigger.onClick, ref: trigger.ref },
				Object.getOwnPropertyDescriptors(trigger.attributes),
			)
		: {};

	if (!trigger) return props.children(triggerProps);

	return (
		<TriggerContext value={null}>{props.children(triggerProps)}</TriggerContext>
	);
}

/**
 * Creates the trigger props of an overlay. When no element takes them (a trigger not reading
 * {@link TriggerContext}) they are applied to `fallbackElement()` once mounted.
 */
export function createTrigger(options: {
	attributes: TriggerAttributes;
	onClick?: (event: MouseEvent) => void;
	fallbackElement: () => Element | null | undefined;
}): Trigger {
	let claimed = false;

	createEffect(
		() => ({ ...options.attributes }),
		(attributes) => {
			if (claimed) return;
			const element = options.fallbackElement();
			if (!element) return;

			for (const [name, value] of Object.entries(attributes)) {
				if (value === undefined) {
					element.removeAttribute(name);
				} else {
					element.setAttribute(name, value);
				}
			}
		},
	);

	onSettled(() => {
		const onClick = options.onClick;
		const element = options.fallbackElement();
		if (claimed || !onClick || !element) return;

		element.addEventListener("click", onClick as EventListener);
		return () => element.removeEventListener("click", onClick as EventListener);
	});

	return {
		attributes: options.attributes,
		onClick: options.onClick,
		ref: () => {
			claimed = true;
		},
	};
}
