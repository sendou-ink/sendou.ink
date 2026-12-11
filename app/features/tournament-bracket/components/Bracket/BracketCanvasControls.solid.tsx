// twin-of: BracketCanvasControls.tsx@4c16868acdd4
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	For,
	onSettled,
	Show,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { Maximize, Minus, Plus } from "~/components/icons/lucide";
import { useHydrated } from "~/hooks/useHydrated";
import { MOBILE_LAYOUT_QUERY } from "~/hooks/useLayoutSize";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./BracketCanvasControls.module.css";

const MINIMAP_MAX_WIDTH = 180;
const MINIMAP_MAX_HEIGHT = 140;
/** Room between a match scrolled out from under the controls and them. */
const CONTROLS_CLEARANCE_GAP_PX = 8;
/** Overflow a match timer sticking out or rounding makes, not worth a minimap. */
const OVERFLOW_SLACK_PX = 8;

type ElementRef = Accessor<HTMLElement | undefined>;

/**
 * Zoom buttons and a minimap floating over the bottom right corner of the bracket canvas, the buttons left out for a
 * bracket shown whole at 100% until zoomed, the minimap only while the bracket doesn't fit. Not there at all below
 * 600px, where there is no canvas: the room they get past the bracket's end would squeeze the rounds out of view.
 */
export function BracketCanvasControls(props: {
	zoom: number;
	onZoomIn: () => void;
	onZoomOut: () => void;
	onResetZoom: () => void;
	onFit: () => void;
	scrollerRef: ElementRef;
	contentRef: ElementRef;
}) {
	const isHydrated = useHydrated();
	const isMobile = useMediaQuery(MOBILE_LAYOUT_QUERY);
	const minimapLayout = useMinimapLayout({
		scrollerRef: props.scrollerRef,
		contentRef: props.contentRef,
		isEnabled: () => !isMobile(),
	});
	// once there, they stay: zooming back to a 100% that fits doesn't pull them from under the pointer
	const isShown = createMemo(
		(wasShown?: boolean) =>
			Boolean(wasShown) ||
			(!isMobile() && (minimapLayout() !== null || props.zoom !== 1)),
	);

	return (
		<div class={styles.controls}>
			{isHydrated() && isShown() && !isMobile() ? (
				<BracketCanvasControlsContent
					zoom={props.zoom}
					onZoomIn={props.onZoomIn}
					onZoomOut={props.onZoomOut}
					onResetZoom={props.onResetZoom}
					onFit={props.onFit}
					scrollerRef={props.scrollerRef}
					contentRef={props.contentRef}
					minimapLayout={minimapLayout()}
				/>
			) : null}
		</div>
	);
}

function BracketCanvasControlsContent(props: {
	zoom: number;
	onZoomIn: () => void;
	onZoomOut: () => void;
	onResetZoom: () => void;
	onFit: () => void;
	scrollerRef: ElementRef;
	contentRef: ElementRef;
	minimapLayout: MinimapLayout | null;
}) {
	const { t } = useTranslation(["tournament"]);
	let controls: HTMLDivElement | undefined;
	usePublishControlsClearance(() => controls, props.scrollerRef);

	return (
		<div
			ref={controls}
			class={styles.controlsContent}
			data-testid="bracket-canvas-controls"
			data-canvas-controls="true"
		>
			<Show when={props.minimapLayout}>
				{(layout) => (
					<BracketMinimap
						layout={layout()}
						zoom={props.zoom}
						scrollerRef={props.scrollerRef}
						contentRef={props.contentRef}
					/>
				)}
			</Show>
			<div class={styles.zoomButtons}>
				<SendouButton
					variant="minimal"
					size="small"
					shape="square"
					icon={<Minus />}
					onClick={() => props.onZoomOut()}
					aria-label={t("tournament:bracket.canvas.zoomOut")}
				/>
				<SendouButton
					variant="minimal"
					size="small"
					class={styles.zoomValue}
					onClick={() => props.onResetZoom()}
					aria-label={t("tournament:bracket.canvas.resetZoom")}
					title={t("tournament:bracket.canvas.resetZoom")}
					data-testid="bracket-zoom-reset"
				>
					{Math.round(props.zoom * 100)}%
				</SendouButton>
				<SendouButton
					variant="minimal"
					size="small"
					shape="square"
					icon={<Plus />}
					onClick={() => props.onZoomIn()}
					aria-label={t("tournament:bracket.canvas.zoomIn")}
				/>
				<SendouButton
					variant="minimal"
					size="small"
					shape="square"
					icon={<Maximize />}
					onClick={() => props.onFit()}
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
	controlsRef: ElementRef,
	scrollerRef: ElementRef,
) {
	// before paint, so a scroll position restored into that room (see `useBracketScrollMemory`) finds it there
	onSettled(() => {
		const controls = controlsRef();
		const scroller = scrollerRef();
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
	});
}

/** Where the matches are in the bracket at 100%, `null` while all of it is in view or when not `isEnabled`. */
function useMinimapLayout(args: {
	scrollerRef: ElementRef;
	contentRef: ElementRef;
	isEnabled: Accessor<boolean>;
}) {
	const [layout, setLayout] = createSignal<MinimapLayout | null>(null);

	// before paint, so the controls and the room they get show in the same frame as the bracket
	createEffect(
		() => args.isEnabled(),
		(isEnabled) => {
			const scroller = args.scrollerRef();
			const content = args.contentRef();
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
		},
	);

	return layout;
}

/**
 * The whole bracket in miniature with the part in view outlined, the viewer's own and the ongoing matches
 * highlighted. Pressing or dragging on it moves the view there.
 */
function BracketMinimap(props: {
	layout: MinimapLayout;
	/** The canvas' zoom, the outline of the view following it. */
	zoom: number;
	scrollerRef: ElementRef;
	contentRef: ElementRef;
}) {
	const { t } = useTranslation(["tournament"]);
	let view: SVGRectElement | undefined;
	let isDragging = false;

	onSettled(() => {
		const scroller = props.scrollerRef();
		const content = props.contentRef();
		if (!scroller || !content) return;

		const updateView = () => {
			if (view) outlineView(view, scroller, content);
		};

		scroller.addEventListener("scroll", updateView, { passive: true });
		return () => scroller.removeEventListener("scroll", updateView);
	});

	// on zoom changes, and when the minimap first shows
	createEffect(
		() => ({ layout: props.layout, zoom: props.zoom }),
		() => {
			const scroller = props.scrollerRef();
			const content = props.contentRef();
			if (!scroller || !content || !view) return;

			outlineView(view, scroller, content);
		},
	);

	const scale = () =>
		Math.min(
			MINIMAP_MAX_WIDTH / props.layout.width,
			MINIMAP_MAX_HEIGHT / props.layout.height,
		);

	const moveViewTo = (
		event: PointerEvent & { currentTarget: SVGSVGElement },
	) => {
		const scroller = props.scrollerRef();
		const content = props.contentRef();
		if (!scroller || !content) return;

		const rect = event.currentTarget.getBoundingClientRect();
		const { x, y, zoom: contentZoom } = bracketContentOffset(scroller, content);
		const contentX = (event.clientX - rect.left) / scale();
		const contentY = (event.clientY - rect.top) / scale();

		scroller.scrollTo({
			left: contentX * contentZoom + x - scroller.clientWidth / 2,
			top: contentY * contentZoom + y - scroller.clientHeight / 2,
		});
	};

	return (
		<svg
			class={styles.minimap}
			width={props.layout.width * scale()}
			height={props.layout.height * scale()}
			viewBox={`0 0 ${props.layout.width} ${props.layout.height}`}
			role="img"
			aria-label={t("tournament:bracket.canvas.minimap")}
			data-testid="bracket-minimap"
			onPointerDown={(event) => {
				moveViewTo(event);
				isDragging = true;
				event.currentTarget.setPointerCapture(event.pointerId);
			}}
			onPointerMove={(event) => {
				if (isDragging) moveViewTo(event);
			}}
			onPointerUp={() => {
				isDragging = false;
			}}
			onPointerCancel={() => {
				isDragging = false;
			}}
		>
			<For
				each={props.layout.matches}
				keyed={(match) => `${match.x}-${match.y}`}
			>
				{(match) => (
					<rect
						class={styles.minimapMatch}
						data-state={match().state}
						x={match().x}
						y={match().y}
						width={match().width}
						height={match().height}
						rx={6}
					/>
				)}
			</For>
			<rect ref={view} class={styles.minimapView} />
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
