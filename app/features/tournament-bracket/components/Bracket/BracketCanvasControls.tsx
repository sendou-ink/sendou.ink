import { Maximize, Minus, Plus } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import { useHydrated } from "~/hooks/useHydrated";
import { useIsomorphicLayoutEffect } from "~/hooks/useIsomorphicLayoutEffect";
import { MOBILE_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import styles from "./BracketCanvasControls.module.css";

const MINIMAP_MAX_WIDTH = 180;
const MINIMAP_MAX_HEIGHT = 140;
/** Room between a match scrolled out from under the controls and them. */
const CONTROLS_CLEARANCE_GAP_PX = 8;
/** Overflow a match timer sticking out or rounding makes, not worth a minimap. */
const OVERFLOW_SLACK_PX = 8;

/**
 * Zoom buttons and a minimap floating over the bottom right corner of the bracket canvas, the buttons left out for a
 * bracket shown whole at 100% until zoomed, the minimap only while the bracket doesn't fit. Not there at all below
 * 600px, where there is no canvas: the room they get past the bracket's end would squeeze the rounds out of view.
 */
export function BracketCanvasControls({
	zoom,
	onZoomIn,
	onZoomOut,
	onResetZoom,
	onFit,
	scrollerRef,
	contentRef,
}: {
	zoom: number;
	onZoomIn: () => void;
	onZoomOut: () => void;
	onResetZoom: () => void;
	onFit: () => void;
	scrollerRef: React.RefObject<HTMLElement | null>;
	contentRef: React.RefObject<HTMLElement | null>;
}) {
	const isHydrated = useHydrated();
	const isMobile = useMediaQuery(MOBILE_LAYOUT_QUERY);
	const minimapLayout = useMinimapLayout({
		scrollerRef,
		contentRef,
		isEnabled: !isMobile,
	});
	// once there, they stay: zooming back to a 100% that fits doesn't pull them from under the pointer
	const [isShown, setIsShown] = React.useState(false);
	if (!isMobile && !isShown && (minimapLayout || zoom !== 1)) {
		setIsShown(true);
	}

	return (
		<div className={styles.controls}>
			{isHydrated && isShown && !isMobile ? (
				<BracketCanvasControlsContent
					zoom={zoom}
					onZoomIn={onZoomIn}
					onZoomOut={onZoomOut}
					onResetZoom={onResetZoom}
					onFit={onFit}
					scrollerRef={scrollerRef}
					contentRef={contentRef}
					minimapLayout={minimapLayout}
				/>
			) : null}
		</div>
	);
}

function BracketCanvasControlsContent({
	zoom,
	onZoomIn,
	onZoomOut,
	onResetZoom,
	onFit,
	scrollerRef,
	contentRef,
	minimapLayout,
}: {
	zoom: number;
	onZoomIn: () => void;
	onZoomOut: () => void;
	onResetZoom: () => void;
	onFit: () => void;
	scrollerRef: React.RefObject<HTMLElement | null>;
	contentRef: React.RefObject<HTMLElement | null>;
	minimapLayout: MinimapLayout | null;
}) {
	const { t } = useTranslation(["tournament"]);
	const ref = React.useRef<HTMLDivElement>(null);
	usePublishControlsClearance(ref, scrollerRef);

	return (
		<div
			ref={ref}
			className={styles.controlsContent}
			data-testid="bracket-canvas-controls"
			data-canvas-controls
		>
			{minimapLayout ? (
				<BracketMinimap
					layout={minimapLayout}
					scrollerRef={scrollerRef}
					contentRef={contentRef}
				/>
			) : null}
			<div className={styles.zoomButtons}>
				<SendouButton
					variant="minimal"
					size="small"
					shape="square"
					icon={<Minus />}
					onClick={onZoomOut}
					aria-label={t("tournament:bracket.canvas.zoomOut")}
				/>
				<SendouButton
					variant="minimal"
					size="small"
					className={styles.zoomValue}
					onClick={onResetZoom}
					aria-label={t("tournament:bracket.canvas.resetZoom")}
					title={t("tournament:bracket.canvas.resetZoom")}
					data-testid="bracket-zoom-reset"
				>
					{Math.round(zoom * 100)}%
				</SendouButton>
				<SendouButton
					variant="minimal"
					size="small"
					shape="square"
					icon={<Plus />}
					onClick={onZoomIn}
					aria-label={t("tournament:bracket.canvas.zoomIn")}
				/>
				<SendouButton
					variant="minimal"
					size="small"
					shape="square"
					icon={<Maximize />}
					onClick={onFit}
					aria-label={t("tournament:bracket.canvas.fit")}
					title={t("tournament:bracket.canvas.fit")}
				/>
			</div>
		</div>
	);
}

interface MinimapLayout {
	width: number;
	height: number;
	matches: Array<{
		x: number;
		y: number;
		width: number;
		height: number;
		state: string;
	}>;
}

/**
 * Publishes on the scroller how far the controls reach in from its right and bottom edges, the room it gets past the
 * bracket's end while they show (see `.canvas` in `index.module.css`), so a match under them can be scrolled out.
 */
function usePublishControlsClearance(
	controlsRef: React.RefObject<HTMLElement | null>,
	scrollerRef: React.RefObject<HTMLElement | null>,
) {
	// before paint, so a scroll position restored into that room (see `useBracketScrollMemory`) finds it there
	useIsomorphicLayoutEffect(() => {
		const controls = controlsRef.current;
		const scroller = scrollerRef.current;
		if (!controls || !scroller) return;

		const setIfChanged = (name: string, px: number) => {
			const value = `${Math.ceil(px)}px`;
			if (scroller.style.getPropertyValue(name) !== value) {
				scroller.style.setProperty(name, value);
			}
		};
		const publish = () => {
			const controlsRect = controls.getBoundingClientRect();
			const scrollerRect = scroller.getBoundingClientRect();
			// not laid out (hidden): measured from the corner of the page it would claim the whole box
			if (controlsRect.width === 0 && controlsRect.height === 0) {
				scroller.style.removeProperty("--canvas-controls-width");
				scroller.style.removeProperty("--canvas-controls-height");
				return;
			}
			setIfChanged(
				"--canvas-controls-width",
				scrollerRect.right - controlsRect.left + CONTROLS_CLEARANCE_GAP_PX,
			);
			setIfChanged(
				"--canvas-controls-height",
				scrollerRect.bottom - controlsRect.top + CONTROLS_CLEARANCE_GAP_PX,
			);
		};

		publish();
		const resizeObserver = new ResizeObserver(publish);
		resizeObserver.observe(controls);

		return () => {
			resizeObserver.disconnect();
			scroller.style.removeProperty("--canvas-controls-width");
			scroller.style.removeProperty("--canvas-controls-height");
		};
	}, [controlsRef, scrollerRef]);
}

/** Where the matches are in the bracket at 100%, `null` while all of it is in view or when not `isEnabled`. */
function useMinimapLayout({
	scrollerRef,
	contentRef,
	isEnabled,
}: {
	scrollerRef: React.RefObject<HTMLElement | null>;
	contentRef: React.RefObject<HTMLElement | null>;
	isEnabled: boolean;
}) {
	const [layout, setLayout] = React.useState<MinimapLayout | null>(null);

	// before paint, so the controls and the room they get show in the same frame as the bracket
	useIsomorphicLayoutEffect(() => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!isEnabled || !scroller || !content) {
			setLayout(null);
			return;
		}

		const measure = () => {
			// the room past the bracket's end for scrolling a match out from under the controls doesn't count
			const style = getComputedStyle(scroller);
			const overflows =
				scroller.scrollWidth - Number.parseFloat(style.paddingRight) >
					scroller.clientWidth + OVERFLOW_SLACK_PX ||
				scroller.scrollHeight - Number.parseFloat(style.paddingBottom) >
					scroller.clientHeight + OVERFLOW_SLACK_PX;
			if (!overflows) {
				setLayout(null);
				return;
			}

			const contentZoom = bracketContentOffset(scroller, content).zoom;
			const contentRect = content.getBoundingClientRect();
			const matches = Array.from(
				content.querySelectorAll<HTMLElement>("[data-minimap-match]"),
				(match) => {
					const rect = match.getBoundingClientRect();
					return {
						x: (rect.left - contentRect.left) / contentZoom,
						y: (rect.top - contentRect.top) / contentZoom,
						width: rect.width / contentZoom,
						height: rect.height / contentZoom,
						state: match.dataset.minimapMatch ?? "",
					};
				},
			);

			setLayout({
				width: contentRect.width / contentZoom,
				height: contentRect.height / contentZoom,
				matches,
			});
		};

		measure();
		const resizeObserver = new ResizeObserver(measure);
		resizeObserver.observe(scroller);
		resizeObserver.observe(content);

		return () => resizeObserver.disconnect();
	}, [scrollerRef, contentRef, isEnabled]);

	return layout;
}

/**
 * The whole bracket in miniature with the part in view outlined, the viewer's own and the ongoing matches
 * highlighted. Pressing or dragging on it moves the view there.
 */
function BracketMinimap({
	layout,
	scrollerRef,
	contentRef,
}: {
	layout: MinimapLayout;
	scrollerRef: React.RefObject<HTMLElement | null>;
	contentRef: React.RefObject<HTMLElement | null>;
}) {
	const { t } = useTranslation(["tournament"]);
	const viewRef = React.useRef<SVGRectElement>(null);
	const isDraggingRef = React.useRef(false);

	React.useEffect(() => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!scroller || !content) return;

		const updateView = () => {
			if (viewRef.current) outlineView(viewRef.current, scroller, content);
		};

		scroller.addEventListener("scroll", updateView, { passive: true });
		return () => scroller.removeEventListener("scroll", updateView);
	}, [scrollerRef, contentRef]);

	// re-renders with the controls on zoom changes, and when the minimap first shows
	useIsomorphicLayoutEffect(() => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		const view = viewRef.current;
		if (!scroller || !content || !view) return;

		outlineView(view, scroller, content);
	});

	const scale = Math.min(
		MINIMAP_MAX_WIDTH / layout.width,
		MINIMAP_MAX_HEIGHT / layout.height,
	);

	const moveViewTo = (event: React.PointerEvent<SVGSVGElement>) => {
		const scroller = scrollerRef.current;
		const content = contentRef.current;
		if (!scroller || !content) return;

		const rect = event.currentTarget.getBoundingClientRect();
		const { x, y, zoom: contentZoom } = bracketContentOffset(scroller, content);
		const contentX = (event.clientX - rect.left) / scale;
		const contentY = (event.clientY - rect.top) / scale;

		scroller.scrollTo({
			left: contentX * contentZoom + x - scroller.clientWidth / 2,
			top: contentY * contentZoom + y - scroller.clientHeight / 2,
		});
	};

	return (
		<svg
			className={styles.minimap}
			width={layout.width * scale}
			height={layout.height * scale}
			viewBox={`0 0 ${layout.width} ${layout.height}`}
			role="img"
			aria-label={t("tournament:bracket.canvas.minimap")}
			data-testid="bracket-minimap"
			onPointerDown={(event) => {
				moveViewTo(event);
				isDraggingRef.current = true;
				event.currentTarget.setPointerCapture(event.pointerId);
			}}
			onPointerMove={(event) => {
				if (isDraggingRef.current) moveViewTo(event);
			}}
			onPointerUp={() => {
				isDraggingRef.current = false;
			}}
			onPointerCancel={() => {
				isDraggingRef.current = false;
			}}
		>
			{layout.matches.map((match) => (
				<rect
					key={`${match.x}-${match.y}`}
					className={styles.minimapMatch}
					data-state={match.state}
					x={match.x}
					y={match.y}
					width={match.width}
					height={match.height}
					rx={6}
				/>
			))}
			<rect ref={viewRef} className={styles.minimapView} />
		</svg>
	);
}

/** Outlines on the minimap the part of the bracket in view, cut to the bracket's edges. */
function outlineView(
	view: SVGRectElement,
	scroller: HTMLElement,
	content: HTMLElement,
) {
	const { x, y, zoom } = bracketContentOffset(scroller, content);
	const contentRect = content.getBoundingClientRect();
	const left = Math.max(0, (scroller.scrollLeft - x) / zoom);
	const top = Math.max(0, (scroller.scrollTop - y) / zoom);
	const right = Math.min(
		contentRect.width / zoom,
		(scroller.scrollLeft - x + scroller.clientWidth) / zoom,
	);
	const bottom = Math.min(
		contentRect.height / zoom,
		(scroller.scrollTop - y + scroller.clientHeight) / zoom,
	);

	view.setAttribute("x", String(left));
	view.setAttribute("y", String(top));
	view.setAttribute("width", String(Math.max(0, right - left)));
	view.setAttribute("height", String(Math.max(0, bottom - top)));
}

/** Where the zoomed content starts within the scroller's scrolled area (its padding) and its zoom. */
export function bracketContentOffset(
	scroller: HTMLElement,
	content: HTMLElement,
) {
	const scrollerRect = scroller.getBoundingClientRect();
	const contentRect = content.getBoundingClientRect();

	return {
		x:
			contentRect.left -
			scrollerRect.left -
			scroller.clientLeft +
			scroller.scrollLeft,
		y:
			contentRect.top -
			scrollerRect.top -
			scroller.clientTop +
			scroller.scrollTop,
		zoom: Number(content.style.zoom) || 1,
	};
}
