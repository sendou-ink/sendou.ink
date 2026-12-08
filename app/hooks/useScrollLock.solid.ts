// twin-of: useScrollLock.ts@85754172c46d
import { type Accessor, createEffect, onSettled } from "solid-js";
import { lockScroll } from "~/modules/scroll-lock/scroll-lock";

export function useScrollLock(locked: Accessor<boolean>) {
	createEffect(locked, (isLocked) => {
		if (!isLocked) return;
		return lockScroll();
	});
}

// Same as `useScrollLock` but specifically for native elements like dialor or popover
export function useScrollLockWhileOpen(
	getElement: () => HTMLElement | undefined,
) {
	onSettled(() => {
		const element = getElement();
		if (!element) return;

		return lockScrollWhileOpen(element);
	});
}

function lockScrollWhileOpen(element: HTMLElement) {
	let release: (() => void) | undefined;
	const syncLock = (isOpen: boolean) => {
		if (isOpen) {
			release ??= lockScroll();
		} else {
			release?.();
			release = undefined;
		}
	};
	const onToggle = (event: Event) => {
		syncLock((event as ToggleEvent).newState === "open");
	};

	element.addEventListener("toggle", onToggle);
	syncLock(isElementOpen(element));
	return () => {
		element.removeEventListener("toggle", onToggle);
		syncLock(false);
	};
}

function isElementOpen(element: HTMLElement) {
	return element instanceof HTMLDialogElement
		? element.open
		: element.matches(":popover-open");
}
