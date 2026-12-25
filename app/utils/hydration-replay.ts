/**
 * Solid records the clicks made before hydration (`_$HY.events`, filled by the inline hydration script)
 * and replays them through the delegated handlers once their elements hydrate. A click whose element
 * has a native action of its own (a link, a `popovertarget`/`commandfor` button, `<summary>`, a
 * checkbox or its label, a submit button) already did it before hydration, so replaying it would do
 * it twice: a handler toggling the same popover, details or state undoes the native toggle. React
 * never saw those clicks. Such clicks are dropped from the replay; a checkbox or radio toggled that
 * way is announced with a `change` event once hydrated instead, so its state catches up, and so is a
 * `<select>`, whose `change` Solid doesn't record.
 */
import { flush, onHydrationEnd } from "solid-js";

type HydrationEvent = [element: Element, event: Event, origin?: EventTarget];

const NATIVELY_ACTIVATED = [
	"a[href]",
	"area[href]",
	"summary",
	"button[popovertarget]",
	"input[popovertarget]",
	"input[type=submit]",
	"input[type=image]",
	"input[type=reset]",
];

/**
 * Drops the pre-hydration clicks the browser already acted on from the replay and announces the changed controls.
 * Call while hydrating, before the page renders: `onHydrationEnd` runs at once outside of it.
 */
export function adoptInputBeforeHydration() {
	const hydration = (
		globalThis as { _$HY?: { events?: HydrationEvent[] | null } }
	)._$HY;
	const events = hydration?.events;
	if (!events) return;

	// where invoker commands are missing, the replayed click is what runs a `commandfor` button
	const nativelyActivated = [
		...NATIVELY_ACTIVATED,
		...("commandForElement" in HTMLButtonElement.prototype
			? ["button[commandfor]"]
			: []),
	].join(", ");
	const changedControls = new Set<HTMLInputElement | HTMLSelectElement>();
	const isReplayed = ([element, event, origin]: HydrationEvent) => {
		const target = origin instanceof Element ? origin : element;
		if (event.type !== "click") {
			if (target instanceof HTMLSelectElement) changedControls.add(target);
			return true;
		}

		const control = toggledControl(target);
		if (control) changedControls.add(control);

		return !(
			control ||
			target.closest(nativelyActivated) ||
			isSubmitButton(target)
		);
	};

	const replayed = events.filter(isReplayed);
	events.splice(0, events.length, ...replayed);
	events.push = (...entries) =>
		Array.prototype.push.apply(events, entries.filter(isReplayed));

	onHydrationEnd(() => {
		// read before dispatching: a handler moves the other controls of its field back to the state
		const changes = [...changedControls].filter(isChanged).map((control) => ({
			control,
			value: control.value,
			checked: "checked" in control && control.checked,
		}));
		for (const { control, value, checked } of changes) {
			if (control instanceof HTMLSelectElement) control.value = value;
			else control.checked = checked;
			control.dispatchEvent(new Event("change", { bubbles: true }));
			flush();
		}
	});
}

/** Whether to announce it: one put back as it was rendered and a radio another one replaced have nothing to tell. */
function isChanged(control: HTMLInputElement | HTMLSelectElement) {
	if (control instanceof HTMLSelectElement) {
		const options = [...control.options];
		const rendered =
			options.findLast((option) => option.defaultSelected) ?? options[0];

		return rendered?.selected === false;
	}

	return (
		control.checked !== control.defaultChecked &&
		(control.type === "checkbox" || control.checked)
	);
}

/** The checkbox or radio a click on `target` (itself or its label's text) toggled. */
function toggledControl(target: Element) {
	const interactive = target.closest("a, button, input, select, textarea");
	const control = interactive ?? target.closest("label")?.control ?? null;
	if (
		!(control instanceof HTMLInputElement) ||
		control.disabled ||
		(control.type !== "checkbox" && control.type !== "radio")
	) {
		return null;
	}

	return control;
}

function isSubmitButton(target: Element) {
	const button = target.closest("button");

	return button !== null && button.type === "submit" && button.form !== null;
}
