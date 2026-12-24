import { useLocation } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	For,
	Match,
	onSettled,
	Switch,
} from "solid-js";
import { FUSE_STICKY_FOOTER_SELECTOR } from "~/components/fuse/Fuse";
import { useUser } from "~/features/auth/core/user";
import { useBracketExpanded } from "~/features/tournament/tournament-context";
import { useDragToScroll } from "~/hooks/useDragToScroll";
import { MOBILE_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import { useNavigationType } from "~/hooks/useNavigationType";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { whenAttached } from "~/utils/when-attached";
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

interface BracketProps {
	bracket: BracketType;
	bracketIdx: number;
	/** Group whose matches were loaded, for the bracket types shown one group at a time. */
	groupId?: number | null;
	exitGroups?: MatchExitGroupsById;
}

export function Bracket(props: BracketProps) {
	const user = useUser();
	const scrollMemoryKey = () => scrollMemoryKeyOf(props);
	const teamId = createMemo(
		() => props.bracket.tournament.teamMemberOfByUser(user())?.id ?? null,
	);

	return (
		<Switch fallback={<EliminationBracket {...props} teamId={teamId()} />}>
			<Match when={props.bracket.type === "round_robin"}>
				<StaticBracketContainer scrollMemoryKey={scrollMemoryKey()}>
					<RoundRobinBracket bracket={props.bracket} teamId={teamId()} />
				</StaticBracketContainer>
			</Match>
			<Match when={props.bracket.type === "swiss"}>
				<StaticBracketContainer scrollMemoryKey={scrollMemoryKey()}>
					<SwissBracket
						bracket={props.bracket}
						bracketIdx={props.bracketIdx}
						groupId={props.groupId}
						teamId={teamId()}
					/>
				</StaticBracketContainer>
			</Match>
		</Switch>
	);
}

function EliminationBracket(props: BracketProps & { teamId: number | null }) {
	const { bracketExpanded, setBracketExpanded } = useBracketExpanded();
	const scrollMemoryKey = () => scrollMemoryKeyOf(props);

	// group of the shipped matches rather than the search param's, so a switch shows once its matches loaded
	const selectedGroupId = () =>
		props.groupId ?? props.bracket.data.group[0]?.id;
	const sides = createMemo(() =>
		props.bracket.type === "single_elimination"
			? (["single"] as const)
			: (["winners", "losers"] as const),
	);
	const focus = createMemo(() =>
		BracketViewport.focus({
			roundIds: props.bracket.preview
				? []
				: sides().flatMap((type) =>
						getRounds({
							type,
							bracketData: props.bracket.data,
							groupId: selectedGroupId(),
						}).map((round) => round.id),
					),
			matches: props.bracket.data.match,
			teamId: props.teamId,
		}),
	);

	return (
		<div class="stack lg">
			{typeof selectedGroupId() === "number" ? (
				<GroupTabs
					bracket={props.bracket}
					selectedGroupId={selectedGroupId()!}
				/>
			) : null}
			<ScrollableBracketContainer
				scrollMemoryKey={scrollMemoryKey()}
				focus={focus()}
			>
				<For each={sides()}>
					{(type) => (
						<EliminationBracketSide
							type={type}
							bracket={props.bracket}
							groupId={selectedGroupId()}
							isExpanded={bracketExpanded()}
							onExpand={() => setBracketExpanded(true)}
							exitGroups={props.exitGroups}
							teamId={props.teamId}
						/>
					)}
				</For>
			</ScrollableBracketContainer>
		</div>
	);
}

// the resolved view rather than the URL: `?idx=0` and no param show the same bracket
function scrollMemoryKeyOf(props: BracketProps) {
	return `${props.bracket.tournament.ctx.id}-${props.bracketIdx}-${
		props.groupId ?? props.bracket.data.group[0]?.id
	}`;
}

type BracketFocus = ReturnType<typeof BracketViewport.focus>;

interface BracketContainerProps {
	children: JSX.Element;
	/** Identifies the bracket view whose scroll position is remembered. */
	scrollMemoryKey: string;
}

function StaticBracketContainer(props: BracketContainerProps) {
	let container: HTMLDivElement | undefined;
	useBracketScrollMemory(
		() => container,
		() => props.scrollMemoryKey,
	);

	return (
		<div
			class={styles.bracket}
			data-testid="brackets-viewer"
			data-bracket-container="true"
			ref={container}
		>
			{props.children}
		</div>
	);
}

/**
 * From 600px up a canvas: as tall as the screen below the sticky nav and above the sticky footer ad, the page
 * scrolling to bring all of it into view and on past it to the footer; zoomable, opened fitted to the box or around what matters
 * to the viewer, with a minimap. Below that the page scrolls and each side shows two rounds at a time,
 * see `useRoundPager`.
 */
function ScrollableBracketContainer(
	props: BracketContainerProps & { focus: BracketFocus },
) {
	const dragToScrollRef = useDragToScroll<HTMLDivElement>();
	let scroller: HTMLDivElement | undefined;
	let content: HTMLDivElement | undefined;
	usePublishStickyFooterAdHeight(() => scroller);
	const zoom = useBracketZoom({
		scrollerRef: () => scroller,
		contentRef: () => content,
		scrollMemoryKey: () => props.scrollMemoryKey,
		focus: () => props.focus,
	});
	useBracketScrollMemory(
		() => scroller,
		() => props.scrollMemoryKey,
		() => content,
	);

	return (
		<div class={styles.breakoutWrapper}>
			<div class={styles.canvas}>
				<div
					class={[styles.bracket, styles.scrollingBracket]}
					data-testid="brackets-viewer"
					data-bracket-container="true"
					data-bracket-scroller="true"
					ref={(el) => {
						scroller = el;
						dragToScrollRef(el);
					}}
				>
					<div
						class={styles.zoomContent}
						style={{ zoom: String(zoom.value()) }}
						data-bracket-zoom="true"
						ref={content}
					>
						{props.children}
					</div>
				</div>
				<BracketCanvasControls
					zoom={zoom.value()}
					onZoomIn={() => zoom.step("in")}
					onZoomOut={() => zoom.step("out")}
					onResetZoom={zoom.reset}
					onFit={zoom.fit}
					scrollerRef={() => scroller}
					contentRef={() => content}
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
 * (the remembered one, see {@link useBracketScrollMemory}) already see it. `value` is an accessor.
 */
function useBracketZoom(args: {
	scrollerRef: Accessor<HTMLElement | undefined>;
	contentRef: Accessor<HTMLElement | undefined>;
	scrollMemoryKey: Accessor<string>;
	focus: Accessor<BracketFocus>;
}) {
	const [value, setValue] = createSignal(1);
	const restoring = useIsRestoringBracketView();
	const location = useLocation();
	const hasScrollToMatch = () =>
		typeof (location.state as BracketsPageState | null)?.scrollToMatchId ===
		"number";

	const apply = (nextZoom: number) => {
		const content = args.contentRef();
		if (content) content.style.zoom = String(nextZoom);
		setValue(nextZoom);
	};

	// the box follows the bracket at the zoom it opened or was fitted at, not at the ones zoomed to after
	let sizedAtZoom: number | null = null;
	const applySizingBox = (nextZoom: number) => {
		apply(nextZoom);

		const scroller = args.scrollerRef();
		const content = args.contentRef();
		if (!scroller || !content) return;

		sizeBoxToContent(scroller, content);
		sizedAtZoom = nextZoom;
	};

	const zoomTo = (
		nextZoom: number,
		anchor?: { clientX: number; clientY: number },
	) => {
		const scroller = args.scrollerRef();
		const content = args.contentRef();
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

	const fit = () => {
		const scroller = args.scrollerRef();
		const content = args.contentRef();
		if (!scroller || !content) return;

		applySizingBox(BracketViewport.clampZoom(fitZoomOf(scroller, content)));
		scroller.scrollTo(0, 0);
	};

	// on opening a view (its key) only, not as what it reads changes while it is open
	createEffect(
		() => ({
			scrollMemoryKey: args.scrollMemoryKey(),
			isRestoring: restoring.any(),
			hasScrollToMatch: hasScrollToMatch(),
			focus: args.focus(),
		}),
		(opening, previous) => {
			if (previous?.scrollMemoryKey === opening.scrollMemoryKey) return;
			const { scrollMemoryKey, isRestoring, focus } = opening;

			const scroller = args.scrollerRef();
			const content = args.contentRef();
			if (!scroller || !content) return;

			return whenAttached(args.scrollerRef, () => {
				if (window.matchMedia(MOBILE_LAYOUT_QUERY).matches) {
					apply(1);
					sizedAtZoom = null;
					return;
				}

				// a first load is a "POP" too, with nothing to restore
				const saved = PersistedState.readMap(bracketScrollPositionPersisted)[
					scrollMemoryKey
				];
				if (isRestoring && saved) {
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
				if (opening.hasScrollToMatch) return;

				scrollToFocus(scroller, content, focus);
			});
		},
	);

	// the bracket changing at that zoom (results coming in, finished rounds hidden or shown) resizes the box
	onSettled(() => {
		const scroller = args.scrollerRef();
		const content = args.contentRef();
		if (!scroller || !content) return;

		const resizeObserver = new ResizeObserver(() => {
			if (currentZoom(content) !== sizedAtZoom) return;

			sizeBoxToContent(scroller, content);
		});
		resizeObserver.observe(content);

		return () => resizeObserver.disconnect();
	});

	onSettled(() => {
		const scroller = args.scrollerRef();
		const content = args.contentRef();
		if (!scroller || !content) return;

		const onWheel = (event: WheelEvent) => {
			if (!event.ctrlKey) return;
			event.preventDefault();

			const pixels =
				event.deltaMode === WheelEvent.DOM_DELTA_LINE
					? event.deltaY * 16
					: event.deltaY;
			zoomTo(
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
			zoomTo(gestureStartZoom * gesture.scale, gesture);
		};

		scroller.addEventListener("wheel", onWheel, { passive: false });
		scroller.addEventListener("gesturestart", onGestureStart);
		scroller.addEventListener("gesturechange", onGestureChange);
		return () => {
			scroller.removeEventListener("wheel", onWheel);
			scroller.removeEventListener("gesturestart", onGestureStart);
			scroller.removeEventListener("gesturechange", onGestureChange);
		};
	});

	return {
		value,
		step: (direction: "in" | "out") => {
			const content = args.contentRef();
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
	ref: Accessor<HTMLElement | undefined>,
) {
	const publish = () => {
		const el = ref();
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
	};

	onSettled(() => whenAttached(ref, publish));
}

/** Whether the bracket view opens where it was left: on back/forward and reload, and coming back from a match page. Fields are accessors. */
function useIsRestoringBracketView() {
	const location = useLocation();
	const navigationType = useNavigationType();
	const isBackFromMatch = () =>
		navigationType() !== "POP" &&
		typeof (location.state as BracketsPageState | null)?.scrollToMatchId ===
			"number";

	return {
		any: () => navigationType() === "POP" || isBackFromMatch(),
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
	ref: Accessor<HTMLElement | undefined>,
	key: Accessor<string>,
	zoomedContentRef?: Accessor<HTMLElement | undefined>,
) {
	const restoring = useIsRestoringBracketView();
	const currentKey = createMemo(key);

	createEffect(
		() => ({
			key: currentKey(),
			navigationType: restoring.navigationType(),
			isBackFromMatch: restoring.isBackFromMatch(),
			isRestoring: restoring.any(),
		}),
		({ key: memoryKey, isBackFromMatch, isRestoring }) => {
			const el = ref();
			if (!el) return;

			const saved = PersistedState.readMap(bracketScrollPositionPersisted)[
				memoryKey
			];
			let restoreFrame = 0;
			const cancelRestore = whenAttached(ref, () => {
				if (!saved || !isRestoring) return;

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
			});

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
			const zoomedContent = zoomedContentRef?.();
			const save = () => {
				PersistedState.writeMapEntry(
					bracketScrollPositionPersisted,
					memoryKey,
					{
						...position,
						...(zoomedContent ? { zoom: currentZoom(zoomedContent) } : {}),
					},
				);
			};

			el.addEventListener("scroll", track, { passive: true });
			window.addEventListener("scroll", track, { passive: true });
			window.addEventListener("pagehide", save);
			return () => {
				cancelRestore();
				cancelAnimationFrame(restoreFrame);
				el.removeEventListener("scroll", track);
				window.removeEventListener("scroll", track);
				window.removeEventListener("pagehide", save);
				save();
			};
		},
	);
}
