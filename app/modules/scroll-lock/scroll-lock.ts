const RELEASE_DELAY_MS = 24;
const SCROLLBAR_WIDTH_PROPERTY = "--scrollbar-width";
const TOUCH_DRAGGED_CONTROL_SELECTOR = 'input[type="range"]';

let lockCount = 0;
let restoreStyles: (() => void) | null = null;
let releaseTimeoutId: number | null = null;

export function lockScroll() {
	cancelScheduledRelease();
	lockCount++;
	restoreStyles ??= applyLockStyles();

	let released = false;
	return () => {
		if (released) return;
		released = true;
		lockCount--;
		if (lockCount === 0) {
			scheduleRelease();
		}
	};
}

export function isScrollLocked() {
	return restoreStyles !== null;
}

function applyLockStyles() {
	const root = document.documentElement;
	const body = document.body;
	const previous = {
		overflow: body.style.overflow,
		paddingRight: body.style.paddingRight,
		scrollbarWidth: root.style.getPropertyValue(SCROLLBAR_WIDTH_PROPERTY),
	};
	const scrollbarWidth = window.innerWidth - root.clientWidth;

	body.style.overflow = "hidden";
	if (scrollbarWidth > 0) {
		// Replace scrollbar with padding instead of using scrollbar-gutter stable because of some Chromium quirk
		const bodyPadding = Number.parseFloat(getComputedStyle(body).paddingRight);
		body.style.paddingRight = `${bodyPadding + scrollbarWidth}px`;
		root.style.setProperty(SCROLLBAR_WIDTH_PROPERTY, `${scrollbarWidth}px`);
	}
	const removeTouchGuard = preventPageTouchScroll();

	return () => {
		body.style.overflow = previous.overflow;
		body.style.paddingRight = previous.paddingRight;
		root.style.setProperty(SCROLLBAR_WIDTH_PROPERTY, previous.scrollbarWidth);
		removeTouchGuard();
	};
}

// iOS still scrolls a hidden overflow page while the keyboard is open, so a drag that starts outside anything scrollable is cancelled
function preventPageTouchScroll() {
	let isDragAllowed = true;

	const onTouchStart = (event: TouchEvent) => {
		isDragAllowed =
			event.touches.length > 1 || startsInTouchScrollable(event.target);
	};
	const onTouchMove = (event: TouchEvent) => {
		if (isDragAllowed || event.touches.length > 1 || !event.cancelable) {
			return;
		}
		event.preventDefault();
	};

	document.addEventListener("touchstart", onTouchStart, {
		capture: true,
		passive: true,
	});
	document.addEventListener("touchmove", onTouchMove, {
		capture: true,
		passive: false,
	});

	return () => {
		document.removeEventListener("touchstart", onTouchStart, {
			capture: true,
		});
		document.removeEventListener("touchmove", onTouchMove, { capture: true });
	};
}

function startsInTouchScrollable(target: EventTarget | null) {
	let element = target instanceof Element ? target : null;
	while (
		element &&
		element !== document.body &&
		element !== document.documentElement
	) {
		if (element.matches(TOUCH_DRAGGED_CONTROL_SELECTOR)) return true;
		if (canScroll(element)) return true;
		element = element.parentElement;
	}

	return false;
}

function canScroll(element: Element) {
	const style = getComputedStyle(element);

	return (
		(isScrollableOverflow(style.overflowY) &&
			element.scrollHeight > element.clientHeight) ||
		(isScrollableOverflow(style.overflowX) &&
			element.scrollWidth > element.clientWidth)
	);
}

function isScrollableOverflow(overflow: string) {
	return overflow === "auto" || overflow === "scroll";
}

function scheduleRelease() {
	cancelScheduledRelease();
	releaseTimeoutId = window.setTimeout(() => {
		releaseTimeoutId = null;
		if (lockCount > 0) return;
		restoreStyles?.();
		restoreStyles = null;
	}, RELEASE_DELAY_MS);
}

function cancelScheduledRelease() {
	if (releaseTimeoutId === null) return;
	window.clearTimeout(releaseTimeoutId);
	releaseTimeoutId = null;
}
