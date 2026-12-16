/**
 * Solid records the clicks made before hydration (`_$HY.events`, filled by the inline hydration script)
 * and replays them through the delegated handlers once their elements hydrate. A click whose element
 * has a native action of its own (a link, a `popovertarget`/`commandfor` button, `<summary>`, a
 * checkbox or its label, a submit button) already did it before hydration, so replaying it would do
 * it twice: a handler toggling the same popover, details or state undoes the native toggle. React
 * never saw those clicks. Such clicks are dropped from the replay; a checkbox or radio toggled that
 * way is announced with a `change` event once hydrated instead, so its state catches up.
 */
import { onHydrationEnd } from "solid-js";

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

/** Drops the pre-hydration clicks the browser already acted on from Solid's replay. Call before hydration. */
export function skipReplayOfNativelyHandledClicks() {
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
	const toggledControls = new Set<HTMLInputElement>();
	const isReplayed = ([element, event, origin]: HydrationEvent) => {
		if (event.type !== "click") return true;

		const target = origin instanceof Element ? origin : element;
		const control = toggledControl(target);
		if (control) toggledControls.add(control);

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
		for (const control of toggledControls) {
			control.dispatchEvent(new Event("change", { bubbles: true }));
		}
	});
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
