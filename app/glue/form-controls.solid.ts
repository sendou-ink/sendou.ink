/**
 * React's attribute syncing of controlled checkboxes and radios: an input React creates on the client gets
 * the `checked` attribute of its initial state (the server render writes it too), later changes only move
 * the `checked` property. Solid only ever sets the property, so a client-created input lacks the attribute.
 */
import { createEffect } from "solid-js";

/** Ref that gives a client-created checkbox/radio the `checked` attribute of its first `checked` value, as React does: `ref={initialCheckedAttribute(() => checked())}`. */
export function initialCheckedAttribute(checked: () => boolean | undefined) {
	let element: HTMLInputElement | undefined;
	let applied = false;

	createEffect(
		() => Boolean(checked()),
		(value) => {
			if (applied || !element) return;

			applied = true;
			if (element.defaultChecked !== value) element.defaultChecked = value;
		},
	);

	return (el: HTMLInputElement) => {
		element = el;
	};
}
