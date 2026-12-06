import * as React from "react";
import { flushSync } from "react-dom";
import { clamp } from "remeda";
import { useIsomorphicLayoutEffect } from "~/hooks/useIsomorphicLayoutEffect";
import { useLatestRef } from "~/hooks/useLatestRef";
import { MOBILE_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { usePrefersReducedMotion } from "~/hooks/usePrefersReducedMotion";
import * as Flip from "~/utils/flip";

/** Scroll events stop coming this long before a swipe counts as settled, where `scrollend` isn't supported. */
const SETTLE_DELAY_MS = 150;
const HEIGHT_ANIMATION_ID = "round-pager-height";

/**
 * Below 600px the rounds of a bracket side are a strip two rounds wide, swiped through a round at a time with
 * scroll snapping (see `BracketColumns.module.css`). The round at the left edge once a swipe settles is the one in
 * focus: the tree lines up from it, packed tight, the matches gliding to their new spots and the side's height along
 * with them, so what is below it slides too. If the page was scrolled past the start of the side, it goes back there.
 * Opens at `initialIdx`.
 */
export function useRoundPager({
	sideRef,
	stripRef,
	roundIds,
	initialIdx,
}: {
	sideRef: React.RefObject<HTMLElement | null>;
	stripRef: React.RefObject<HTMLElement | null>;
	/** The rounds shown in order, the strip going back to the first when they change (e.g. finished rounds hidden or shown again). */
	roundIds: number[];
	initialIdx: number;
}) {
	const isEnabled = useMediaQuery(MOBILE_LAYOUT_QUERY);
	const prefersReducedMotion = usePrefersReducedMotion();
	const [focusIdx, setFocusIdx] = React.useState(initialIdx);
	const lastIdx = Math.max(0, roundIds.length - 1);
	const shownFocusIdx = clamp(focusIdx, { min: 0, max: lastIdx });

	const roundsKey = roundIds.join(",");
	const [focusedRoundsKey, setFocusedRoundsKey] = React.useState(roundsKey);
	if (roundsKey !== focusedRoundsKey) {
		setFocusedRoundsKey(roundsKey);
		setFocusIdx(0);
	}

	useIsomorphicLayoutEffect(() => {
		const strip = stripRef.current;
		if (!isEnabled || !strip) return;

		strip.scrollLeft = shownFocusIdx * roundWidth(strip);
	}, [isEnabled]);

	const isFirstRoundsRef = React.useRef(true);
	useIsomorphicLayoutEffect(() => {
		if (isFirstRoundsRef.current) {
			isFirstRoundsRef.current = false;
			return;
		}

		const strip = stripRef.current;
		if (isEnabled && strip) strip.scrollLeft = 0;
	}, [roundsKey]);

	const focusOn = (idx: number) => {
		if (idx === shownFocusIdx) return;

		const side = sideRef.current;
		const strip = stripRef.current;
		if (prefersReducedMotion || !side || !strip) {
			flushSync(() => setFocusIdx(idx));
			revealStartOf(side, "instant");
			return;
		}

		// in-page animations, unlike a view transition, stay under the sticky ad and nav and leave the rest of the page as is
		const matchesBefore = Flip.snapshot(side);
		const heightBefore = strip.getBoundingClientRect().height;
		flushSync(() => setFocusIdx(idx));
		Flip.play(side, matchesBefore);
		glideHeight(strip, heightBefore);
		revealStartOf(side, "smooth");
	};

	const latestFocusOn = useLatestRef(focusOn);
	React.useEffect(() => {
		const strip = stripRef.current;
		if (!isEnabled || !strip) return;

		let isTouching = false;
		let settleTimeout = 0;

		const settle = () => {
			window.clearTimeout(settleTimeout);
			if (isTouching) return;

			const width = roundWidth(strip);
			if (!width) return;

			latestFocusOn.current(
				clamp(Math.round(strip.scrollLeft / width), {
					min: 0,
					max: lastIdx,
				}),
			);
		};
		const onScroll = () => {
			window.clearTimeout(settleTimeout);
			settleTimeout = window.setTimeout(settle, SETTLE_DELAY_MS);
		};
		const onTouchStart = () => {
			isTouching = true;
		};
		const onTouchEnd = () => {
			isTouching = false;
			onScroll();
		};

		strip.addEventListener("scroll", onScroll, { passive: true });
		strip.addEventListener("scrollend", settle);
		strip.addEventListener("touchstart", onTouchStart, { passive: true });
		strip.addEventListener("touchend", onTouchEnd, { passive: true });
		strip.addEventListener("touchcancel", onTouchEnd, { passive: true });
		return () => {
			window.clearTimeout(settleTimeout);
			strip.removeEventListener("scroll", onScroll);
			strip.removeEventListener("scrollend", settle);
			strip.removeEventListener("touchstart", onTouchStart);
			strip.removeEventListener("touchend", onTouchEnd);
			strip.removeEventListener("touchcancel", onTouchEnd);
		};
	}, [isEnabled, stripRef, lastIdx, latestFocusOn]);

	return { isEnabled, focusIdx: shownFocusIdx };
}

function roundWidth(strip: HTMLElement) {
	return strip.querySelector<HTMLElement>("[data-round-id]")?.offsetWidth ?? 0;
}

function revealStartOf(side: HTMLElement | null, behavior: ScrollBehavior) {
	if (!side) return;

	const top = side.getBoundingClientRect().top;
	if (top < 0) window.scrollBy({ top, behavior });
}

/**
 * Takes the strip from the height it had (mid-glide the one it shows) to the one it has now in step with the matches
 * gliding, so what is below it slides instead of jumping. Shrinking, it keeps room at its bottom for the matches gliding
 * up from there; growing, it is cut off at its old height. Either way nothing pokes out of it.
 */
function glideHeight(strip: HTMLElement, from: number) {
	for (const animation of strip.getAnimations()) {
		if (animation.id === HEIGHT_ANIMATION_ID) Flip.cancel(animation);
	}

	const to = strip.getBoundingClientRect().height;
	if (Math.abs(to - from) < 1) return;

	const options = {
		id: HEIGHT_ANIMATION_ID,
		duration: Flip.MOVE_DURATION_MS,
		easing: Flip.EASING,
	};
	if (to < from) {
		Flip.animate(
			strip,
			{ paddingBlockEnd: [`${from - to}px`, "0px"] },
			options,
		);
		return;
	}

	// smaller than its rounds the strip clips them, its grid row keeping their height (no room to stretch them into)
	Flip.animate(strip, { height: [`${from}px`, `${to}px`] }, options);
}
