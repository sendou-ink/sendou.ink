import { clamp } from "remeda";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	flush,
} from "solid-js";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { MOBILE_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { usePrefersReducedMotion } from "~/hooks/usePrefersReducedMotion";
import * as Flip from "~/utils/flip";
import { whenAttached } from "~/utils/when-attached";

/** Scroll events stop coming this long before a swipe counts as settled, where `scrollend` isn't supported. */
const SETTLE_DELAY_MS = 150;
const HEIGHT_ANIMATION_ID = "round-pager-height";

/**
 * Below 600px the rounds of a bracket side are a strip two rounds wide, swiped through a round at a time with
 * scroll snapping (see `BracketColumns.module.css`). The round at the left edge once a swipe settles is the one in
 * focus: the tree lines up from it, packed tight, the matches gliding to their new spots and the side's height along
 * with them, so what is below it slides too. If the page was scrolled past the start of the side, it goes back there.
 * Opens at `initialIdx`. Returns accessors `isEnabled` and `focusIdx`.
 */
export function useRoundPager(args: {
	sideRef: Accessor<HTMLElement | undefined>;
	stripRef: Accessor<HTMLElement | undefined>;
	/** The rounds shown in order, the strip going back to the first when they change (e.g. finished rounds hidden or shown again). */
	roundIds: Accessor<number[]>;
	initialIdx: Accessor<number>;
}) {
	const isEnabled = useMediaQuery(MOBILE_LAYOUT_QUERY);
	const prefersReducedMotion = usePrefersReducedMotion();
	const roundsKey = createMemo(() => args.roundIds().join(","));
	const [initialRoundsKey] = createSeededSignal(() => roundsKey());
	const [seededIdx] = createSeededSignal(() => args.initialIdx());
	// back to the first round when the rounds change
	const [focusIdx, setFocusIdx] = createSignal(() =>
		roundsKey() === initialRoundsKey() ? seededIdx() : 0,
	);
	const lastIdx = createMemo(() => Math.max(0, args.roundIds().length - 1));
	const shownFocusIdx = () => clamp(focusIdx(), { min: 0, max: lastIdx() });

	// on the pager turning on or off only, the focus moving with the strip's own scroll
	createEffect(
		() => ({ enabled: isEnabled(), idx: shownFocusIdx() }),
		(current, previous) => {
			if (previous && previous.enabled === current.enabled) return;

			if (!current.enabled) return;

			return whenAttached(args.stripRef, () => {
				const strip = args.stripRef();
				if (strip) strip.scrollLeft = current.idx * roundWidth(strip);
			});
		},
	);

	createEffect(
		() => ({ roundsKey: roundsKey(), enabled: isEnabled() }),
		(current, previous) => {
			if (!previous || previous.roundsKey === current.roundsKey) return;

			const strip = args.stripRef();
			if (current.enabled && strip) strip.scrollLeft = 0;
		},
	);

	const focusOn = (idx: number) => {
		if (idx === shownFocusIdx()) return;

		const side = args.sideRef();
		const strip = args.stripRef();
		if (prefersReducedMotion() || !side || !strip) {
			setFocusIdx(idx);
			flush();
			revealStartOf(side, "instant");
			return;
		}

		// in-page animations, unlike a view transition, stay under the sticky ad and nav and leave the rest of the page as is
		const matchesBefore = Flip.snapshot(side);
		const heightBefore = strip.getBoundingClientRect().height;
		setFocusIdx(idx);
		flush();
		Flip.play(side, matchesBefore);
		glideHeight(strip, heightBefore);
		revealStartOf(side, "smooth");
	};

	createEffect(
		() => ({ enabled: isEnabled(), lastIdx: lastIdx() }),
		({ enabled, lastIdx: maxIdx }) => {
			const strip = args.stripRef();
			if (!enabled || !strip) return;

			let isTouching = false;
			let settleTimeout = 0;

			const settle = () => {
				window.clearTimeout(settleTimeout);
				if (isTouching) return;

				const width = roundWidth(strip);
				if (!width) return;

				focusOn(
					clamp(Math.round(strip.scrollLeft / width), {
						min: 0,
						max: maxIdx,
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
		},
	);

	return { isEnabled, focusIdx: shownFocusIdx };
}

function roundWidth(strip: HTMLElement) {
	return strip.querySelector<HTMLElement>("[data-round-id]")?.offsetWidth ?? 0;
}

function revealStartOf(
	side: HTMLElement | undefined,
	behavior: ScrollBehavior,
) {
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
