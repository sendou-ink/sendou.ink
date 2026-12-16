/**
 * Pointer event drag and drop for the Solid build, standing in for `@dnd-kit` (React only). Pages that
 * used dnd-kit keep its DOM: the sortable attributes on the dragged elements and the hidden screen
 * reader instructions and live region a `DndContext` renders after its children.
 */
import { type Accessor, createSignal, onSettled } from "solid-js";

const SCREEN_READER_INSTRUCTIONS =
	"\n    To pick up a draggable item, press the space bar.\n    While dragging, use the arrow keys to move the item.\n    Press space again to drop the item in its new position, or press escape to cancel.\n  ";

const LIVE_REGION_STYLE = {
	position: "fixed",
	top: "0px",
	left: "0px",
	width: "1px",
	height: "1px",
	margin: "-1px",
	border: "0px",
	padding: "0px",
	overflow: "hidden",
	clip: "rect(0px, 0px, 0px, 0px)",
	"clip-path": "inset(100%)",
	"white-space": "nowrap",
} as const;

/** Click suppression after a drop, as dnd-kit's sensors do (their document listeners outlive the drag by this long). */
const CLICK_SUPPRESSION_MS = 50;

const uniqueIdCounters: Record<string, number> = {};

/** The transition dnd-kit's `useSortable` gives the items moving out of the way of a dragged one. */
export const SORT_TRANSITION = "transform 200ms ease";
/** What dnd-kit's `useSortable` leaves on an item at rest once its list has rendered again. */
export const IDLE_SORTABLE_TRANSITION = "transform 0ms linear";

export interface Point {
	x: number;
	y: number;
}

type Distance =
	| number
	| { x: number }
	| { y: number }
	| { x: number; y: number };

/** dnd-kit's activation constraint: moved past `distance`, or held for `delay` without moving past `tolerance`. None starts the drag at once. */
export type ActivationConstraint =
	| { distance: Distance; tolerance?: Distance; delay?: number }
	| { delay: number; tolerance: Distance; distance?: Distance }
	| undefined;

export interface PointerDragHandlers {
	onStart: (delta: Point, point: Point) => void;
	onMove: (delta: Point, point: Point) => void;
	onEnd: () => void;
	onCancel: () => void;
}

/**
 * Follows a pointer from its `pointerdown`, starting the drag once `activation` is met. Escape, a
 * `pointercancel`, a resize or the page being hidden cancel it. Returns a silent stop.
 */
export function trackPointerDrag(
	downEvent: PointerEvent,
	handlers: PointerDragHandlers,
	activation: ActivationConstraint,
) {
	if (!downEvent.isPrimary || downEvent.button !== 0) return;

	const origin = pointOf(downEvent);
	const listeners = new AbortController();
	const options = { signal: listeners.signal, passive: false };
	let isActive = false;
	let point = origin;
	let grabbingCursorStyle: HTMLStyleElement | null = null;

	const delta = () => ({ x: point.x - origin.x, y: point.y - origin.y });
	const activate = () => {
		if (isActive) return;
		isActive = true;
		window.getSelection()?.removeAllRanges();
		// steady while the dragged element lags a frame behind the pointer
		if (downEvent.pointerType !== "touch") {
			grabbingCursorStyle = createGrabbingCursorStyle();
		}
		handlers.onStart(delta(), point);
	};
	const activationTimeout =
		activation?.delay !== undefined
			? setTimeout(activate, activation.delay)
			: undefined;
	const stop = () => {
		clearTimeout(activationTimeout);
		listeners.abort();
		grabbingCursorStyle?.remove();
		grabbingCursorStyle = null;
		if (isActive) suppressClicks();
	};
	const cancel = () => {
		stop();
		if (isActive) handlers.onCancel();
	};

	window.addEventListener(
		"pointermove",
		(event) => {
			if (event.pointerId !== downEvent.pointerId) return;

			point = pointOf(event);
			if (isActive) {
				if (event.cancelable) event.preventDefault();
				handlers.onMove(delta(), point);
				return;
			}

			if (
				activation?.tolerance !== undefined &&
				hasExceededDistance(delta(), activation.tolerance)
			) {
				stop();
				return;
			}
			if (
				activation?.distance !== undefined &&
				hasExceededDistance(delta(), activation.distance)
			) {
				activate();
			}
		},
		options,
	);
	window.addEventListener(
		"pointerup",
		(event) => {
			if (event.pointerId !== downEvent.pointerId) return;

			stop();
			if (isActive) handlers.onEnd();
		},
		options,
	);
	window.addEventListener(
		"pointercancel",
		(event) => {
			if (event.pointerId === downEvent.pointerId) cancel();
		},
		options,
	);
	window.addEventListener("resize", cancel, options);
	document.addEventListener("visibilitychange", cancel, options);
	document.addEventListener(
		"keydown",
		(event) => {
			if (event.key === "Escape") cancel();
		},
		options,
	);
	window.addEventListener(
		"touchmove",
		(event) => {
			if (isActive && event.cancelable) event.preventDefault();
		},
		options,
	);
	window.addEventListener(
		"contextmenu",
		(event) => event.preventDefault(),
		options,
	);
	window.addEventListener(
		"dragstart",
		(event) => event.preventDefault(),
		options,
	);
	document.addEventListener(
		"selectionchange",
		() => {
			if (isActive) window.getSelection()?.removeAllRanges();
		},
		options,
	);

	if (activation === undefined) activate();

	return stop;
}

/**
 * The screen reader side of a drag context: `describedById` for the sortable elements' `aria-describedby`,
 * `announce` for the live region and `Markup`, the hidden instructions and the live region, rendered once
 * mounted (where the `DndContext` rendered them, after its children).
 */
export function createDndAccessibility(options?: {
	/** The `id` the `DndContext` was given, which dnd-kit takes as the instructions' id. */
	id?: string;
}) {
	const describedById = options?.id ?? uniqueId("DndDescribedBy");
	// numbered when first rendered, as dnd-kit numbers it only once a `DndContext` renders
	let liveRegionId: string | undefined;
	const liveRegionIdOnRender = () => {
		liveRegionId ??= uniqueId("DndLiveRegion");
		return liveRegionId;
	};
	const [isMounted, setIsMounted] = createSignal(false);
	const [announcement, setAnnouncement] = createSignal("");

	onSettled(() => {
		setIsMounted(true);
	});

	function Markup() {
		return (
			<>
				{isMounted() ? (
					<>
						<div id={describedById} style={{ display: "none" }}>
							{SCREEN_READER_INSTRUCTIONS}
						</div>
						<div
							id={liveRegionIdOnRender()}
							style={LIVE_REGION_STYLE}
							role="status"
							aria-live="assertive"
							aria-atomic="true"
						>
							{announcement()}
						</div>
					</>
				) : null}
			</>
		);
	}

	return {
		describedById,
		announce: (text: string) => setAnnouncement(text),
		Markup,
	};
}

/** What dnd-kit's live region says, by default, about a drag. */
export const announcements = {
	dragStart: (activeId: string) => `Picked up draggable item ${activeId}.`,
	dragOver: (activeId: string, overId: string | null) =>
		overId
			? `Draggable item ${activeId} was moved over droppable area ${overId}.`
			: `Draggable item ${activeId} is no longer over a droppable area.`,
	dragEnd: (activeId: string, overId: string | null) =>
		overId
			? `Draggable item ${activeId} was dropped over droppable area ${overId}`
			: `Draggable item ${activeId} was dropped.`,
	dragCancel: (activeId: string) =>
		`Dragging was cancelled. Draggable item ${activeId} was dropped.`,
};

/** The attributes dnd-kit's `useSortable` puts on a sortable element (`aria-pressed` while it is dragged). */
export function sortableAttributes(
	describedById: string,
	isDragging: Accessor<boolean>,
) {
	return {
		role: "button",
		tabindex: 0,
		"aria-disabled": "false",
		get "aria-pressed"() {
			return isDragging() ? "true" : undefined;
		},
		"aria-roledescription": "sortable",
		"aria-describedby": describedById,
	} as const;
}

/** A `translate3d` transform as dnd-kit's `CSS.Transform` writes it, `undefined` without a transform. */
export function transformToString(
	transform: Point | null,
	{ scale = true } = {},
) {
	if (!transform) return undefined;

	// rounded as dnd-kit's `CSS.Transform` does
	const translate = `translate3d(${transform.x ? Math.round(transform.x) : 0}px, ${transform.y ? Math.round(transform.y) : 0}px, 0)`;
	return scale ? `${translate} scaleX(1) scaleY(1)` : translate;
}

function uniqueId(prefix: string) {
	const id = (uniqueIdCounters[prefix] ?? -1) + 1;
	uniqueIdCounters[prefix] = id;

	return `${prefix}-${id}`;
}

function suppressClicks() {
	const stopClick = (event: MouseEvent) => event.stopPropagation();
	document.addEventListener("click", stopClick, { capture: true });
	setTimeout(
		() => document.removeEventListener("click", stopClick, { capture: true }),
		CLICK_SUPPRESSION_MS,
	);
}

function pointOf(event: PointerEvent): Point {
	return { x: event.clientX, y: event.clientY };
}

function hasExceededDistance(delta: Point, measurement: Distance) {
	const dx = Math.abs(delta.x);
	const dy = Math.abs(delta.y);

	if (typeof measurement === "number") {
		return Math.sqrt(dx ** 2 + dy ** 2) > measurement;
	}
	if ("x" in measurement && "y" in measurement) {
		return dx > measurement.x && dy > measurement.y;
	}
	if ("x" in measurement) return dx > measurement.x;

	return dy > measurement.y;
}

function createGrabbingCursorStyle() {
	const style = document.createElement("style");
	style.textContent = "* { cursor: grabbing !important; }";
	document.head.appendChild(style);
	return style;
}
