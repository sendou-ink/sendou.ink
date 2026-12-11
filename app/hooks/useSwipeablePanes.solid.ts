// twin-of: useSwipeablePanes.ts@554e56e79e7f
import * as R from "remeda";
import { type Accessor, createEffect, onSettled } from "solid-js";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

/** Marks a pane of the strip, its value is the pane's key. */
const PANE_ATTRIBUTE = "data-pane";

/**
 * A horizontal scroll-snap strip of full-width panes swiped between, with a tab list that follows it: the pane
 * scrolled into view becomes the selection and `scrollToPane` (for tab clicks) scrolls to a pane.
 *
 * Spread `stripProps` on the scroll container and mark every pane inside it with `data-pane="<key>"`. The strip's
 * layout (`overflow-x: auto`, `scroll-snap-type`, full-width panes) is the caller's CSS, so it can be mobile only.
 * `layoutRef` (a ref callback) goes on the element holding both the tab list and the strip: landing on another pane
 * while scrolled past the tabs scrolls the page back up to it, as panes differ in height.
 *
 * The strip stays on the selected pane when the selection changes from elsewhere, panes come and go or the strip
 * is resized.
 */
export function useSwipeablePanes(options: {
	selectedKey: Accessor<string | null>;
	onSelectionChange: (key: string) => void;
}) {
	let layout: HTMLDivElement | undefined;
	let strip: HTMLDivElement | undefined;
	let clickedPane: string | null = null;
	let settledPane: string | null = null;
	let isTouching = false;
	let knownSelectedKey: string | null = null;
	let paneKeys: string | null = null;
	const prefersReducedMotion = usePrefersReducedMotion();

	const select = (key: string) => {
		knownSelectedKey = key;
		if (key !== options.selectedKey()) options.onSelectionChange(key);
	};

	const scrollToPane = (key: string) => {
		select(key);

		const pane = strip ? findPane(strip, key) : null;
		if (!strip || !pane) return;

		const offset = offsetFromStripStart(strip, pane);
		const willScroll =
			Math.abs(offset) >= 1 && strip.scrollWidth > strip.clientWidth;
		// the panes passed on the way would otherwise each take the tab for a moment
		clickedPane = willScroll ? key : null;

		strip.scrollBy({
			left: offset,
			behavior: prefersReducedMotion() ? "instant" : "smooth",
		});
	};

	const alignToSelectedPane = (selectedKey: string | null) => {
		if (!strip || !selectedKey) return;
		if (isTouching || clickedPane) return;

		const pane = findPane(strip, selectedKey);
		if (!pane) return;

		settledPane = selectedKey;
		const offset = offsetFromStripStart(strip, pane);
		if (Math.abs(offset) < 1) return;

		strip.scrollBy({ left: offset, behavior: "instant" });
	};

	const alignIfChanged = (selectedKey: string | null) => {
		if (!strip) return;

		const currentPaneKeys = panesOf(strip)
			.map((pane) => pane.getAttribute(PANE_ATTRIBUTE))
			.join(",");
		const havePanesChanged = currentPaneKeys !== paneKeys;
		const isSelectedFromElsewhere = selectedKey !== knownSelectedKey;
		paneKeys = currentPaneKeys;
		knownSelectedKey = selectedKey;

		if (havePanesChanged || isSelectedFromElsewhere) {
			alignToSelectedPane(selectedKey);
		}
	};

	createEffect(options.selectedKey, alignIfChanged);

	onSettled(() => {
		const element = strip;
		if (!element) return;

		let width = element.clientWidth;
		const resizeObserver = new ResizeObserver(() => {
			if (element.clientWidth === width) return;

			width = element.clientWidth;
			// a resize cuts a tab click's scroll short, its scroll events may never come
			clickedPane = null;
			alignToSelectedPane(options.selectedKey());
		});
		resizeObserver.observe(element);

		// panes coming and going
		const mutationObserver = new MutationObserver(() =>
			alignIfChanged(options.selectedKey()),
		);
		mutationObserver.observe(element, {
			childList: true,
			subtree: true,
			attributeFilter: [PANE_ATTRIBUTE],
		});

		return () => {
			resizeObserver.disconnect();
			mutationObserver.disconnect();
		};
	});

	const selectPaneInView = () => {
		if (!strip) return;

		const paneInView = closestPane(strip)?.getAttribute(PANE_ATTRIBUTE);
		if (!paneInView) return;

		if (clickedPane) {
			if (paneInView === clickedPane) clickedPane = null;
			return;
		}

		select(paneInView);
	};

	const scrollUpToSettledPane = () => {
		if (isTouching) return;
		if (!layout?.isConnected || !strip) return;

		const pane = closestPane(strip);
		const isAtRest = pane && Math.abs(offsetFromStripStart(strip, pane)) < 1;
		if (!isAtRest) return;

		const paneKey = pane.getAttribute(PANE_ATTRIBUTE);
		if (paneKey === settledPane) return;
		settledPane = paneKey;

		const stickyHeaderHeight = Number.parseFloat(
			getComputedStyle(document.documentElement).scrollPaddingTop,
		);
		const tabList = layout.querySelector("[role='tablist']");
		const areTabsInView =
			tabList &&
			tabList.getBoundingClientRect().bottom > (stickyHeaderHeight || 0);
		if (areTabsInView) return;

		layout.scrollIntoView({
			block: "start",
			inline: "nearest",
			behavior: prefersReducedMotion() ? "instant" : "smooth",
		});
	};

	// selects right away as a swipe cancelling a tab click's scroll before it moved fires no scroll event
	const releaseClickedPane = () => {
		clickedPane = null;
		selectPaneInView();
	};

	const endTouch = () => {
		isTouching = false;
		scrollUpToSettledPane();
	};

	return {
		layoutRef: (element: HTMLDivElement) => {
			layout = element;
		},
		scrollToPane,
		stripProps: {
			ref: (element: HTMLDivElement) => {
				strip = element;
			},
			onScroll: () => {
				selectPaneInView();
				scrollUpToSettledPane();
			},
			onScrollEnd: () => {
				releaseClickedPane();
				scrollUpToSettledPane();
			},
			onPointerDown: releaseClickedPane,
			onTouchStart: () => {
				isTouching = true;
				releaseClickedPane();
			},
			onTouchEnd: endTouch,
			onTouchCancel: endTouch,
			onWheel: releaseClickedPane,
		},
	};
}

function panesOf(strip: HTMLElement) {
	return [...strip.querySelectorAll<HTMLElement>(`[${PANE_ATTRIBUTE}]`)];
}

function findPane(strip: HTMLElement, key: string) {
	return panesOf(strip).find(
		(pane) => pane.getAttribute(PANE_ATTRIBUTE) === key,
	);
}

function closestPane(strip: HTMLElement) {
	return R.firstBy(panesOf(strip), (pane) =>
		Math.abs(offsetFromStripStart(strip, pane)),
	);
}

function offsetFromStripStart(strip: HTMLElement, element: Element) {
	return (
		element.getBoundingClientRect().left - strip.getBoundingClientRect().left
	);
}
