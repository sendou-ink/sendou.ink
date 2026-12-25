/**
 * Controlled date and time inputs the way React does it: the input's value is written only when it differs from the
 * input's own and only real value changes are reported, so a partially typed date (value "") is neither cleared nor
 * re-reported. The input also takes the value as its `defaultValue`, for the server render. Not as its `value`, which
 * Solid writes again whenever another attribute of the input changes.
 */
import { type Accessor, createEffect } from "solid-js";

/** Keeps the input given to `ref` at `value`. `hasChanged` tells in its `onInput` whether there is a new value to report. */
export function createControlledValue(value: Accessor<string>) {
	let input: HTMLInputElement | undefined;
	let trackedValue = "";

	createEffect(value, (next, previous) => {
		if (!input) return;
		// changed before hydration: the replayed event reports it
		if (previous === undefined && input.value !== input.defaultValue) {
			trackedValue = next;
			return;
		}
		if (input.value !== next) input.value = next;
		trackedValue = input.value;
	});

	return {
		ref: (element: HTMLInputElement) => {
			input = element;
		},
		hasChanged: (element: HTMLInputElement) => {
			if (element.value === trackedValue) return false;
			trackedValue = element.value;
			return true;
		},
	};
}
