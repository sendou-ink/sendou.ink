/**
 * Attribute syncing of controlled checkboxes and radios: Solid only ever sets the `checked` property, so an
 * input created on the client is given the `checked` attribute of its initial state here (the server render
 * writes it itself). Later changes only move the property.
 *
 * A radio also shows its `checked` until the parent changes it (`restoreCheckedRadios`): a choice the
 * parent refuses or fails to save would otherwise stay on screen, and picking it again would report nothing.
 */
import { createEffect } from "solid-js";

const checkedStates = new WeakMap<
	HTMLInputElement,
	() => boolean | undefined
>();

/** Ref that gives a client-created checkbox/radio the `checked` attribute of its first `checked` value: `ref={initialCheckedAttribute(() => checked())}`. */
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
		checkedStates.set(el, checked);
	};
}

/** Puts every radio of the changed one's group back to its `checked` value. Call in `onChange` before the parent's handler. */
export function restoreCheckedRadios(changed: HTMLInputElement) {
	const sameName = document.querySelectorAll<HTMLInputElement>(
		`input[type="radio"][name="${CSS.escape(changed.name)}"]`,
	);
	for (const radio of sameName) {
		const checked = checkedStates.get(radio);
		if (checked && radio.form === changed.form) {
			radio.checked = Boolean(checked());
		}
	}
}
