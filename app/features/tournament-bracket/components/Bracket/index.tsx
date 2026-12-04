import clsx from "clsx";
import * as React from "react";
import { useLocation, useNavigationType } from "react-router";
import { FUSE_STICKY_FOOTER_SELECTOR } from "~/components/fuse/Fuse";
import { useUser } from "~/features/auth/core/user";
import { useBracketExpanded } from "~/features/tournament/routes/to.$id";
import { useDragToScroll } from "~/hooks/useDragToScroll";
import { useIsomorphicLayoutEffect } from "~/hooks/useIsomorphicLayoutEffect";
import { MOBILE_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import type { Bracket as BracketType } from "../../core/Bracket";
import type { MatchExitGroupsById } from "../../core/Bracket/Bracket";
import * as BracketViewport from "../../core/BracketViewport";
import { getRounds } from "../../core/rounds";
import type { BracketsPageState } from "../../routes/to.$id.brackets";
import { bracketScrollPositionPersisted } from "../../tournament-bracket-persisted";
import {
	BracketCanvasControls,
	bracketContentOffset,
} from "./BracketCanvasControls";
import { EliminationBracketSide } from "./Elimination";
import { GroupTabs } from "./GroupTabs";
import styles from "./index.module.css";
import { RoundRobinBracket } from "./RoundRobin";
import { SwissBracket } from "./Swiss";

const WHEEL_ZOOM_SPEED = 0.002;

export function Bracket({
	bracket,
	bracketIdx,
	groupId,
	exitGroups,
}: {
	bracket: BracketType;
	bracketIdx: number;
	/** Group whose matches were loaded, for the bracket types shown one group at a time. */
	groupId?: number | null;
	exitGroups?: MatchExitGroupsById;
}) {
	const { bracketExpanded, setBracketExpanded } = useBracketExpanded();
	const user = useUser();
	// the resolved view rather than the URL: `?idx=0` and no param show the same bracket
	const scrollMemoryKey = `${bracket.tournament.ctx.id}-${bracketIdx}-${
		groupId ?? bracket.data.group[0]?.id
	}`;

	if (bracket.type === "round_robin") {
		return (
			<BracketContainer scrollMemoryKey={scrollMemoryKey}>
				<RoundRobinBracket bracket={bracket} />
			</BracketContainer>
		);
	}

	if (bracket.type === "swiss") {
		return (
			<BracketContainer scrollMemoryKey={scrollMemoryKey}>
				<SwissBracket
					bracket={bracket}
					bracketIdx={bracketIdx}
					groupId={groupId}
				/>
			</BracketContainer>
		);
	}

	// group of the shipped matches rather than the search param's, so a switch shows once its matches loaded
	const selectedGroupId = groupId ?? bracket.data.group[0]?.id;
	const teamId = user
		? (bracket.tournament.teamMemberOfByUser(user)?.id ?? null)
		: null;
	const sides =
		bracket.type === "single_elimination"
			? (["single"] as const)
			: (["winners", "losers"] as const);
	const focus = BracketViewport.focus({
		roundIds: bracket.preview
			? []
			: sides.flatMap((type) =>
					getRounds({
						type,
						bracketData: bracket.data,
						groupId: selectedGroupId,
					}).map((round) => round.id),
				),
		matches: bracket.data.match,
		teamId,
	});

	return (
		<div className="stack lg">
			{typeof selectedGroupId === "number" ? (
				<GroupTabs bracket={bracket} selectedGroupId={selectedGroupId} />
			) : null}
			<BracketContainer
				scrollMemoryKey={scrollMemoryKey}
				scrollable
				focus={focus}
			>
				{sides.map((type) => (
					<EliminationBracketSide
						key={type}
						type={type}
						bracket={bracket}
						groupId={selectedGroupId}
						isExpanded={bracketExpanded}
						onExpand={() => setBracketExpanded(true)}
						exitGroups={exitGroups}
						teamId={teamId}
					/>
				))}
			</BracketContainer>
		</div>
	);
}

type BracketFocus = ReturnType<typeof BracketViewport.focus>;

interface BracketContainerProps {
	children: React.ReactNode;
	/** Identifies the bracket view whose scroll position is remembered. */
	scrollMemoryKey: string;
}

function BracketContainer({
	scrollable = false,
	focus,
	...rest
}: BracketContainerProps & { scrollable?: boolean; focus?: BracketFocus }) {
	if (!scrollable || !focus) {
		return <StaticBracketContainer {...rest} />;
	}

	return <ScrollableBracketContainer {...rest} focus={focus} />;
}

function StaticBracketContainer({
	children,
	scrollMemoryKey,
}: BracketContainerProps) {
	const ref = React.useRef<HTMLDivElement>(null);
	useBracketScrollMemory(ref, scrollMemoryKey);

	return (
		<div
			className={styles.bracket}
			data-testid="brackets-viewer"
			data-bracket-container
			ref={ref}
		>
			{children}
		</div>
	);
}

/**
 * From 600px up a canvas: as tall as the screen below the sticky nav and above the sticky footer ad, the page
 * scrolling to bring all of it into view and on past it to the footer; zoomable, opened fitted to the box or around what matters
 * to the viewer, with a minimap. Below that the page scrolls and each side shows two rounds at a time,
 * see `useRoundPager`.
 */
function ScrollableBracketContainer({
	children,
	scrollMemoryKey,
	focus,
}: BracketContainerProps & { focus: BracketFocus }) {
	const ref = useDragToScroll<HTMLDivElement>();
	const contentRef = React.useRef<HTMLDivElement>(null);
	usePublishStickyFooterAdHeight(ref);
	const zoom = useBracketZoom({
		scrollerRef: ref,
		contentRef,
		scrollMemoryKey,
		focus,
	});
	useBracketScrollMemory(ref, scrollMemoryKey, contentRef);

	return (
		<div className={styles.breakoutWrapper}>
			<div className={styles.canvas}>
				<div
					className={clsx(styles.bracket, styles.scrollingBracket)}
					data-testid="brackets-viewer"
					data-bracket-container
					data-bracket-scroller
					ref={ref}
				>
					<div
						className={styles.zoomContent}
						style={{ zoom: zoom.value }}
						data-bracket-zoom
						ref={contentRef}
					>
						{children}
					</div>
				</div>
				<BracketCanvasControls
					zoom={zoom.value}
					onZoomIn={() => zoom.step("in")}
					onZoomOut={() => zoom.step("out")}
					onResetZoom={zoom.reset}
					onFit={zoom.fit}
					scrollerRef={ref}
					contentRef={contentRef}
				/>
			</div>
		</div>
	);
}

/**
 * Zoom of the bracket canvas via CSS `zoom` on the content, so the scrolled area follows it. Opens restoring
 * the remembered zoom when the view is restored, otherwise fitted to the box when that keeps it readable,
 * otherwise at 100% scrolled to the viewer's own match or the leftmost round being played. Ctrl + wheel
 * (also what a trackpad pinch sends) and Safari's pinch gesture zoom around the pointer.
 *
 * Applied to the element right away besides the state, so the scroll positions set in the same commit
 * (the remembered one, see {@link useBracketScrollMemory}) already see it.
 */
function useBracketZoom({
	scrollerRef,
	contentRef,
	scrollMemoryKey,
	focus,
}: {
	scrollerRef: React.RefObject<HTMLElement | null>;
	contentRef: React.RefObject<HTMLElement | null>;
	scrollMemoryKey: string;
	focus: BracketFocus;
}) {
	const [value, setValue] = React.useState(1);
	const { any: restoring } = useIsRestoringBracketView();
	const location = useLocation();
	const hasScrollToMatch =
		typeof (location.state as BracketsPageState | null)?.scrollToMatchId ===
		"number";

	const apply = (nextZoom: number) => {
		if (contentRef.current) contentRef.current.style.zoom = String(nextZoom);
		setValue(nextZoom);
	};

	// the box follows the bracket at the zoom it opened or was fitted at, not at the ones zoomed to after
	const sizedAtZoomRef = React.useRef<number | null>(null);
	const applySizingBox = (nextZoom: number) => {
		apply(nextZoom);

		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!scroller || !content) return;

		sizeBoxToContent(scroller, content);
		sizedAtZoomRef.current = nextZoom;
	};

	const zoomTo = (
		nextZoom: number,
		anchor?: { clientX: number; clientY: number },
	) => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!scroller || !content) return;

		const zoom = currentZoom(content);
		const clamped = BracketViewport.clampZoom(nextZoom);
		if (clamped === zoom) return;

		const scrollerRect = scroller.getBoundingClientRect();
		const boxLeft = scrollerRect.left + scroller.clientLeft;
		const boxTop = scrollerRect.top + scroller.clientTop;
		const scroll = BracketViewport.scrollAfterZoom({
			zoom,
			nextZoom: clamped,
			scroll: { left: scroller.scrollLeft, top: scroller.scrollTop },
			anchor: anchor
				? { x: anchor.clientX - boxLeft, y: anchor.clientY - boxTop }
				: { x: scroller.clientWidth / 2, y: scroller.clientHeight / 2 },
			contentOffset: bracketContentOffset(scroller, content),
		});

		apply(clamped);
		scroller.scrollLeft = scroll.left;
		scroller.scrollTop = scroll.top;
	};

	const latestZoomTo = React.useRef(zoomTo);
	latestZoomTo.current = zoomTo;

	const fit = () => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!scroller || !content) return;

		applySizingBox(BracketViewport.clampZoom(fitZoomOf(scroller, content)));
		scroller.scrollTo(0, 0);
	};

	useIsomorphicLayoutEffect(() => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!scroller || !content) return;

		if (window.matchMedia(MOBILE_LAYOUT_QUERY).matches) {
			apply(1);
			sizedAtZoomRef.current = null;
			return;
		}

		const openZoomed = () => {
			// a first load is a "POP" too, with nothing to restore
			const saved = PersistedState.readMap(bracketScrollPositionPersisted)[
				scrollMemoryKey
			];
			if (restoring && saved) {
				applySizingBox(saved.zoom ?? 1);
				return;
			}

			content.style.zoom = "1";
			const zoom = fitZoomOf(scroller, content);
			if (zoom >= BracketViewport.MIN_FIT_ZOOM) {
				applySizingBox(zoom);
				return;
			}

			applySizingBox(1);
			// scrolled to by the page, see `useScrollToMatchOnLoad`
			if (hasScrollToMatch) return;

			scrollToFocus(scroller, content, focus);
		};

		openZoomed();
	}, [scrollMemoryKey]);

	// the bracket changing at that zoom (results coming in, finished rounds hidden or shown) resizes the box
	React.useEffect(() => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!scroller || !content) return;

		const resizeObserver = new ResizeObserver(() => {
			if (currentZoom(content) !== sizedAtZoomRef.current) return;

			sizeBoxToContent(scroller, content);
		});
		resizeObserver.observe(content);

		return () => resizeObserver.disconnect();
	}, [scrollerRef, contentRef]);

	React.useEffect(() => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!scroller || !content) return;

		const onWheel = (event: WheelEvent) => {
			if (!event.ctrlKey) return;
			event.preventDefault();

			const pixels =
				event.deltaMode === WheelEvent.DOM_DELTA_LINE
					? event.deltaY * 16
					: event.deltaY;
			latestZoomTo.current(
				currentZoom(content) * Math.exp(-pixels * WHEEL_ZOOM_SPEED),
				event,
			);
		};

		// Safari sends its own events for a trackpad pinch
		let gestureStartZoom = 1;
		const onGestureStart = (event: Event) => {
			event.preventDefault();
			gestureStartZoom = currentZoom(content);
		};
		const onGestureChange = (event: Event) => {
			event.preventDefault();
			const gesture = event as Event & {
				scale: number;
				clientX: number;
				clientY: number;
			};
			latestZoomTo.current(gestureStartZoom * gesture.scale, gesture);
		};

		scroller.addEventListener("wheel", onWheel, { passive: false });
		scroller.addEventListener("gesturestart", onGestureStart);
		scroller.addEventListener("gesturechange", onGestureChange);
		return () => {
			scroller.removeEventListener("wheel", onWheel);
			scroller.removeEventListener("gesturestart", onGestureStart);
			scroller.removeEventListener("gesturechange", onGestureChange);
		};
	}, [scrollerRef, contentRef]);

	return {
		value,
		step: (direction: "in" | "out") => {
			const content = contentRef.current;
			if (content) {
				zoomTo(BracketViewport.steppedZoom(currentZoom(content), direction));
			}
		},
		reset: () => zoomTo(1),
		fit,
	};
}

function currentZoom(content: HTMLElement) {
	return Number(content.style.zoom) || 1;
}

/** The zoom fitting the content in the box: its height on the tournament page, elsewhere up to its `max-height`. */
function fitZoomOf(scroller: HTMLElement, content: HTMLElement) {
	const zoom = currentZoom(content);
	const contentRect = content.getBoundingClientRect();
	const maxHeight = Number.parseFloat(getComputedStyle(scroller).maxHeight);
	const borderX = scroller.offsetWidth - scroller.clientWidth;
	const borderY = scroller.offsetHeight - scroller.clientHeight;
	const areaWidth =
		scroller.closest(`.${styles.breakoutWrapper}`)?.clientWidth ??
		scroller.offsetWidth;

	return BracketViewport.fitZoom({
		content: {
			width: contentRect.width / zoom,
			height: contentRect.height / zoom,
		},
		box: {
			width: areaWidth - borderX,
			height:
				(Number.isFinite(maxHeight) ? maxHeight : scroller.offsetHeight) -
				borderY,
		},
	});
}

/** Sizes the box to the bracket at its current zoom, the CSS keeping it within the room there is (see `.scrollingBracket`). */
function sizeBoxToContent(scroller: HTMLElement, content: HTMLElement) {
	const contentRect = content.getBoundingClientRect();
	const borderX = scroller.offsetWidth - scroller.clientWidth;
	const borderY = scroller.offsetHeight - scroller.clientHeight;

	scroller.style.setProperty(
		"--bracket-box-width",
		`${Math.ceil(contentRect.width + borderX)}px`,
	);
	scroller.style.setProperty(
		"--bracket-box-height",
		`${Math.ceil(contentRect.height + borderY)}px`,
	);
}

/** The viewer's own match centered, otherwise the leftmost round being played at the left edge (where the first round would be). */
function scrollToFocus(
	scroller: HTMLElement,
	content: HTMLElement,
	focus: BracketFocus,
) {
	const scrollerRect = scroller.getBoundingClientRect();

	if (focus.ownMatch) {
		const match = scroller.querySelector(
			`[data-match-id="${focus.ownMatch.id}"]`,
		);
		if (match) {
			const rect = match.getBoundingClientRect();
			scroller.scrollLeft +=
				rect.left +
				rect.width / 2 -
				(scrollerRect.left + scroller.clientWidth / 2);
			scroller.scrollTop +=
				rect.top +
				rect.height / 2 -
				(scrollerRect.top + scroller.clientHeight / 2);
			return;
		}
	}

	const liveColumnLefts = focus.liveRoundIds.flatMap((roundId) => {
		const column = scroller.querySelector(`[data-round-id="${roundId}"]`);
		return column ? [column.getBoundingClientRect().left] : [];
	});
	if (liveColumnLefts.length === 0) return;

	scroller.scrollLeft +=
		Math.min(...liveColumnLefts) -
		scrollerRect.left -
		Number.parseFloat(getComputedStyle(content).paddingLeft);
}

/**
 * Inside a breakout container (see `mainBreakout`) publishes the height of the sticky footer ad as
 * `--sticky-footer-ad-height`, which CSS keeps clear of when capping the bracket's height to the screen.
 */
function usePublishStickyFooterAdHeight(
	ref: React.RefObject<HTMLElement | null>,
) {
	useIsomorphicLayoutEffect(() => {
		const el = ref.current;
		if (!el?.closest("[data-main-breakout]")) return;

		let stickyFooterAd: Element | null = null;

		const update = () => {
			el.style.setProperty(
				"--sticky-footer-ad-height",
				`${stickyFooterAd?.getBoundingClientRect().height ?? 0}px`,
			);
		};

		const resizeObserver = new ResizeObserver(update);

		const trackStickyFooterAd = () => {
			const ad = document.querySelector(FUSE_STICKY_FOOTER_SELECTOR);
			if (ad === stickyFooterAd) return;

			if (stickyFooterAd) resizeObserver.unobserve(stickyFooterAd);
			stickyFooterAd = ad;
			if (ad) resizeObserver.observe(ad);
			update();
		};

		trackStickyFooterAd();

		const bodyChildrenObserver = new MutationObserver(trackStickyFooterAd);
		bodyChildrenObserver.observe(document.body, { childList: true });

		return () => {
			resizeObserver.disconnect();
			bodyChildrenObserver.disconnect();
		};
	}, [ref]);
}

/** Whether the bracket view opens where it was left: on back/forward and reload, and coming back from a match page. */
function useIsRestoringBracketView() {
	const location = useLocation();
	const navigationType = useNavigationType();
	const isBackFromMatch =
		navigationType !== "POP" &&
		typeof (location.state as BracketsPageState | null)?.scrollToMatchId ===
			"number";

	return {
		any: navigationType === "POP" || isBackFromMatch,
		isBackFromMatch,
		navigationType,
	} as const;
}

/**
 * Remembers where the bracket view was left: the container's own scroll position (and zoom, see {@link useBracketZoom})
 * always and the window's too when coming back via a match link (`<ScrollRestoration />` only restores the window,
 * on back/forward and reload).
 */
function useBracketScrollMemory(
	ref: React.RefObject<HTMLElement | null>,
	key: string,
	zoomedContentRef?: React.RefObject<HTMLElement | null>,
) {
	const {
		any: isRestoring,
		isBackFromMatch,
		navigationType,
	} = useIsRestoringBracketView();

	useIsomorphicLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;

		const saved = PersistedState.readMap(bracketScrollPositionPersisted)[key];
		let restoreFrame = 0;
		if (saved && isRestoring) {
			el.scrollLeft = saved.left;
			el.scrollTop = saved.top;
			if (isBackFromMatch) window.scrollTo(0, saved.windowY);

			// a spot in the room the canvas controls make past the bracket's end only exists once they render
			if (el.scrollLeft !== saved.left || el.scrollTop !== saved.top) {
				restoreFrame = requestAnimationFrame(() => {
					el.scrollLeft = saved.left;
					el.scrollTop = saved.top;
				});
			}
		}

		// tracked as it happens: by the time of unmount the element no longer reports its scroll
		const read = () => ({
			left: el.scrollLeft,
			top: el.scrollTop,
			windowY: window.scrollY,
		});
		let position = read();
		const track = () => {
			position = read();
		};
		// its inline style still tells after unmount
		const zoomedContent = zoomedContentRef?.current;
		const save = () => {
			PersistedState.writeMapEntry(bracketScrollPositionPersisted, key, {
				...position,
				...(zoomedContent ? { zoom: currentZoom(zoomedContent) } : {}),
			});
		};

		el.addEventListener("scroll", track, { passive: true });
		window.addEventListener("scroll", track, { passive: true });
		window.addEventListener("pagehide", save);
		return () => {
			cancelAnimationFrame(restoreFrame);
			el.removeEventListener("scroll", track);
			window.removeEventListener("scroll", track);
			window.removeEventListener("pagehide", save);
			save();
		};
	}, [ref, key, navigationType, isBackFromMatch]);
}
