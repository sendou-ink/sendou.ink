/**
 * Reorderable lists and grids: a pointer drag and a keyboard drag (space or enter picks an item up, the
 * arrow keys move it, space drops it and escape cancels). Items keep their place in the DOM while dragged
 * and move by transforms, the order only changes once the item is dropped.
 */
import type { JSX } from "@solidjs/web";
import { createSignal, onFlush, onSettled } from "solid-js";
import {
	type ActivationConstraint,
	announcements,
	createDndAccessibility,
	type Point,
	SORT_TRANSITION,
	sortableAttributes,
	trackPointerDrag,
	transformToString,
} from "~/components/DragAndDrop";
import { arrayMove } from "~/utils/arrays";

const DEFAULT_ACTIVATION: ActivationConstraint = { distance: 4 };
const AUTO_SCROLL_EDGE_SHARE = 0.2;
const AUTO_SCROLL_MAX_SPEED_PX = 20;
const OVERLAY_Z_INDEX = 999;
const DROP_ANIMATION_MS = 250;
const OVERLAY_TRANSITION = `transform ${DROP_ANIMATION_MS}ms ease`;
const NO_OFFSET: Point = { x: 0, y: 0 };

const ARROW_KEY_DIRECTIONS: Record<string, Point | undefined> = {
	ArrowUp: { x: 0, y: -1 },
	ArrowDown: { x: 0, y: 1 },
	ArrowLeft: { x: -1, y: 0 },
	ArrowRight: { x: 1, y: 0 },
};

/** Items of a `grid` wrap on lines and are dragged freely, those of a `list` only up and down. */
type Layout = "list" | "grid";

interface Drag<Id> {
	id: Id;
	ids: Id[];
	fromIndex: number;
	overIndex: number;
	/** Where the items were on screen when the drag started. */
	rects: DOMRect[];
	list: HTMLElement;
	listStart: Point;
	/** How far the dragged item has moved within the list. */
	delta: Point;
	/** How far it has moved on screen, not the same once something has scrolled. */
	screenDelta: Point;
	/** `null` when dragged with a pointer. */
	keyboardHandle: HTMLElement | null;
}

interface Drop<Id> {
	id: Id;
	startRect: DOMRect;
	screenDelta: Point;
	isAnimating: boolean;
}

/**
 * Drag state and handlers of a list ordered by `ids`. Items have to share a parent element, register with
 * `itemRef` and take `itemStyle(id)`; the element starting the drag takes `handleProps(id)`.
 */
export function createSortable<Id extends string | number>(args: {
	ids: () => Id[];
	/** `overId` is the item whose place the dragged one took. */
	onReorder: (ids: Id[], activeId: Id, overId: Id) => void;
	onDragStart?: () => void;
	layout?: Layout;
	/** The dragged item stays in its target place, `overlayStyle()` positions a preview of `overlayId()` under the pointer. */
	withOverlay?: boolean;
	activation?: (event: PointerEvent) => ActivationConstraint;
	disabled?: () => boolean;
}) {
	const layout = args.layout ?? "list";
	const [drag, setDrag] = createSignal<Drag<Id> | null>(null);
	const [drop, setDrop] = createSignal<Drop<Id> | null>(null);
	const accessibility = createDndAccessibility();
	const itemElements = new Map<Id, HTMLElement>();
	// signal reads lag writes until the next flush, handlers read this one
	let latestDrag: Drag<Id> | null = null;
	let stopTracking: (() => void) | undefined;
	let stopAutoScroll: (() => void) | undefined;
	let dragListeners: AbortController | undefined;
	let stopDropAnimation: (() => void) | undefined;

	onSettled(() => () => {
		stopTracking?.();
		stopAutoScroll?.();
		dragListeners?.abort();
		stopDropAnimation?.();
	});

	const writeDrag = (value: Drag<Id> | null) => {
		latestDrag = value;
		setDrag(value);
	};

	const start = (id: Id, keyboardHandle: HTMLElement | null) => {
		stopDropAnimation?.();
		setDrop(null);
		const ids = args.ids();
		const fromIndex = ids.indexOf(id);
		const list = itemElements.get(id)?.parentElement;
		if (fromIndex === -1 || !list) return null;

		const started: Drag<Id> = {
			id,
			ids,
			fromIndex,
			overIndex: fromIndex,
			rects: ids.map(
				(itemId) =>
					itemElements.get(itemId)?.getBoundingClientRect() ?? new DOMRect(),
			),
			list,
			listStart: topLeft(list),
			delta: NO_OFFSET,
			screenDelta: NO_OFFSET,
			keyboardHandle,
		};
		writeDrag(started);

		dragListeners = new AbortController();
		window.addEventListener("scroll", followScroll, {
			capture: true,
			passive: true,
			signal: dragListeners.signal,
		});
		args.onDragStart?.();
		accessibility.announce(announcements.dragStart(String(id)));

		return started;
	};

	const moveOver = (overIndex: number, delta: Point, screenDelta: Point) => {
		const current = latestDrag;
		if (!current) return;

		if (overIndex !== current.overIndex) {
			accessibility.announce(
				announcements.dragOver(
					String(current.id),
					String(current.ids[overIndex]),
				),
			);
		}
		writeDrag({ ...current, overIndex, delta, screenDelta });
	};

	const moveWithPointer = (pointerDelta: Point) => {
		const current = latestDrag;
		if (!current) return;

		const scrolled = scrolledBy(current);
		const delta = {
			x: pointerDelta.x - scrolled.x,
			y: pointerDelta.y - scrolled.y,
		};
		const from = center(current.rects[current.fromIndex]);
		const overIndex = closestIndex(
			{ x: from.x + delta.x, y: from.y + delta.y },
			current.rects,
		);
		moveOver(overIndex, delta, pointerDelta);
	};

	const moveToIndex = (overIndex: number) => {
		const current = latestDrag;
		if (!current) return;

		const scrolled = scrolledBy(current);
		const delta = makeRoomOffset(
			{ ...current, overIndex },
			current.fromIndex,
			layout,
		);
		moveOver(overIndex, delta, {
			x: delta.x + scrolled.x,
			y: delta.y + scrolled.y,
		});
	};

	const followScroll = () => {
		if (!latestDrag) return;

		if (latestDrag.keyboardHandle) moveToIndex(latestDrag.overIndex);
		else moveWithPointer(latestDrag.screenDelta);
	};

	const finish = (shouldDrop: boolean) => {
		const current = latestDrag;
		stopTracking = undefined;
		stopAutoScroll?.();
		dragListeners?.abort();
		writeDrag(null);
		if (!current) return;

		const overId = current.ids[current.overIndex];
		accessibility.announce(
			shouldDrop
				? announcements.dragEnd(String(current.id), String(overId))
				: announcements.dragCancel(String(current.id)),
		);
		// once the drag has ended on screen: a mutation called here would hold the end back until it answers
		if (shouldDrop) onFlush(() => reorder(current.id, overId));
		if (args.withOverlay) animateDrop(current);
		else restoreFocus(current);
	};

	const reorder = (activeId: Id, overId: Id) => {
		const ids = args.ids();
		const from = ids.indexOf(activeId);
		const to = ids.indexOf(overId);
		if (from === -1 || to === -1 || from === to) return;

		args.onReorder(arrayMove(ids, from, to), activeId, overId);
	};

	/** The overlay moves into the item's place, measured once the list has rendered the drop. */
	const animateDrop = (current: Drag<Id>) => {
		const startRect = current.rects[current.fromIndex];
		const dropping = { id: current.id, startRect };
		let timeout: ReturnType<typeof setTimeout> | undefined;
		const end = () => {
			setDrop(null);
			restoreFocus(current);
		};

		setDrop({
			...dropping,
			screenDelta: current.screenDelta,
			isAnimating: false,
		});
		const frame = requestAnimationFrame(() => {
			const rect = itemElements.get(current.id)?.getBoundingClientRect();
			if (!rect) return end();

			setDrop({
				...dropping,
				screenDelta: {
					x: rect.left - startRect.left,
					y: rect.top - startRect.top,
				},
				isAnimating: true,
			});
			timeout = setTimeout(end, DROP_ANIMATION_MS);
		});
		stopDropAnimation = () => {
			cancelAnimationFrame(frame);
			clearTimeout(timeout);
		};
	};

	const onPointerDown = (event: PointerEvent, id: Id) => {
		if (args.disabled?.() || latestDrag) return;

		stopTracking = trackPointerDrag(
			event,
			{
				onStart: (delta) => {
					const started = start(id, null);
					if (!started) return;

					moveWithPointer(delta);
					stopAutoScroll = autoScroll({
						list: started.list,
						pointerY: () => event.clientY + (latestDrag?.screenDelta.y ?? 0),
						onScroll: followScroll,
					});
				},
				onMove: moveWithPointer,
				onEnd: () => finish(true),
				onCancel: () => finish(false),
			},
			args.activation?.(event) ?? DEFAULT_ACTIVATION,
		);
	};

	const onKeyDown = (event: KeyboardEvent, id: Id) => {
		if (args.disabled?.() || latestDrag || !isPickUpKey(event)) return;

		event.preventDefault();
		if (!start(id, event.currentTarget as HTMLElement)) return;

		// the window's events drive the drag, as the handle loses focus when the overlay hides its item
		const options = { capture: true, signal: dragListeners?.signal };
		const dropOnLeave = () => finish(true);
		window.addEventListener("keydown", onDragKeyDown, options);
		window.addEventListener("focusin", dropOnLeave, options);
		window.addEventListener("pointerdown", dropOnLeave, options);
	};

	const onDragKeyDown = (event: KeyboardEvent) => {
		const current = latestDrag;
		const direction = ARROW_KEY_DIRECTIONS[event.code];
		const isDrop = isPickUpKey(event);
		if (!current || (!direction && !isDrop && event.code !== "Escape")) return;

		event.preventDefault();
		// a drop would pick the item up again and a cancel close the dialog around the list
		event.stopPropagation();

		if (!direction) return finish(isDrop);

		const overIndex = closestIndexInDirection(
			current.rects,
			current.overIndex,
			direction,
		);
		if (overIndex === null) return;

		const shownIds = arrayMove(
			current.ids,
			current.fromIndex,
			current.overIndex,
		);
		itemElements.get(shownIds[overIndex])?.scrollIntoView({ block: "nearest" });
		moveToIndex(overIndex);
	};

	const itemStyle = (id: Id): JSX.CSSProperties | undefined => {
		const current = drag();
		if (!current) return drop()?.id === id ? { opacity: 0 } : undefined;

		const index = current.ids.indexOf(id);
		if (index === -1) return undefined;

		if (id === current.id && !args.withOverlay && !current.keyboardHandle) {
			return {
				transform: transformToString({
					x: layout === "grid" ? current.delta.x : 0,
					y: current.delta.y,
				}),
			};
		}

		return {
			transform: transformToString(makeRoomOffset(current, index, layout)),
			transition: SORT_TRANSITION,
		};
	};

	const overlayStyle = (): JSX.CSSProperties | undefined => {
		const current = drag();
		const dropping = drop();
		const rect = current?.rects[current.fromIndex] ?? dropping?.startRect;
		if (!rect) return undefined;

		return {
			position: "fixed",
			"box-sizing": "border-box",
			"touch-action": "none",
			width: `${rect.width}px`,
			height: `${rect.height}px`,
			top: `${rect.top}px`,
			left: `${rect.left}px`,
			transform: transformToString(
				current?.screenDelta ?? dropping?.screenDelta ?? null,
			),
			transition: (current ? current.keyboardHandle : dropping?.isAnimating)
				? OVERLAY_TRANSITION
				: undefined,
			"z-index": OVERLAY_Z_INDEX,
		};
	};

	const isDragging = (id: Id) => drag()?.id === id;

	return {
		itemRef: (element: HTMLElement, id: Id) => {
			itemElements.set(id, element);
		},
		itemStyle,
		isDragging,
		handleProps: (id: Id) => ({
			onPointerDown: (event: PointerEvent) => onPointerDown(event, id),
			onKeyDown: (event: KeyboardEvent) => onKeyDown(event, id),
		}),
		/** The ARIA attributes of a sortable, for its item or its handle. */
		attributes: (id: Id) =>
			sortableAttributes(accessibility.describedById, () => isDragging(id)),
		Accessibility: accessibility.Markup,
		/** The item `overlayStyle()` is for, until the overlay has landed in its place. */
		overlayId: () => drag()?.id ?? drop()?.id ?? null,
		overlayStyle,
	};
}

function isPickUpKey(event: KeyboardEvent) {
	return event.code === "Space" || event.code === "Enter";
}

/** Moving an item in the DOM or hiding it blurs its handle. */
function restoreFocus(drag: Drag<unknown>) {
	const handle = drag.keyboardHandle;
	if (!handle) return;

	requestAnimationFrame(() => {
		if (document.activeElement === document.body) handle.focus();
	});
}

function topLeft(element: HTMLElement): Point {
	const rect = element.getBoundingClientRect();
	return { x: rect.left, y: rect.top };
}

/** How far scrolling has moved the list on screen since the drag started. */
function scrolledBy(drag: Drag<unknown>): Point {
	const now = topLeft(drag.list);
	return { x: now.x - drag.listStart.x, y: now.y - drag.listStart.y };
}

function center(rect: DOMRect): Point {
	return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function distanceTo(target: Point, rect: DOMRect) {
	const { x, y } = center(rect);
	return Math.hypot(target.x - x, target.y - y);
}

function closestIndex(target: Point, rects: DOMRect[]) {
	let closest = 0;
	for (const [index, rect] of rects.entries()) {
		if (distanceTo(target, rect) < distanceTo(target, rects[closest])) {
			closest = index;
		}
	}

	return closest;
}

function closestIndexInDirection(
	rects: DOMRect[],
	fromIndex: number,
	direction: Point,
) {
	const from = center(rects[fromIndex]);
	let closest: number | null = null;
	for (const [index, rect] of rects.entries()) {
		const { x, y } = center(rect);
		const isInDirection =
			(x - from.x) * direction.x + (y - from.y) * direction.y > 0;
		if (
			isInDirection &&
			(closest === null ||
				distanceTo(from, rect) < distanceTo(from, rects[closest]))
		) {
			closest = index;
		}
	}

	return closest;
}

/** From an item's place to the one it takes if the dragged item is dropped now. */
function makeRoomOffset(
	drag: Pick<Drag<unknown>, "rects" | "fromIndex" | "overIndex">,
	index: number,
	layout: Layout,
): Point {
	const { rects, fromIndex, overIndex } = drag;

	if (layout === "grid") {
		const target = arrayMove(rects, overIndex, fromIndex)[index];
		return {
			x: target.left - rects[index].left,
			y: target.top - rects[index].top,
		};
	}

	const dragged = rects[fromIndex];
	const over = rects[overIndex];
	if (index === fromIndex) {
		return {
			x: 0,
			y:
				fromIndex < overIndex
					? over.bottom - dragged.bottom
					: over.top - dragged.top,
		};
	}

	const step =
		dragged.height + (rects.length > 1 ? rects[1].top - rects[0].bottom : 0);
	if (index > fromIndex && index <= overIndex) return { x: 0, y: -step };
	if (index < fromIndex && index >= overIndex) return { x: 0, y: step };

	return NO_OFFSET;
}

/** Scrolls what the list is in while the pointer is held near the top or bottom of it. Returns the stop. */
function autoScroll(args: {
	list: HTMLElement;
	pointerY: () => number;
	onScroll: () => void;
}) {
	const containers = scrollContainers(args.list);
	let frame = requestAnimationFrame(function scroll() {
		if (containers.some((it) => scrollNearEdge(it, args.pointerY()))) {
			args.onScroll();
		}
		frame = requestAnimationFrame(scroll);
	});

	return () => cancelAnimationFrame(frame);
}

interface ScrollContainer {
	element: Element;
	/** From when the drag started, as the dragged item stretches what it is moved past the end of. */
	maxScrollTop: number;
}

/** The closest first. Ends at a sticky or fixed element, as scrolling what is around one doesn't move the list. */
function scrollContainers(list: HTMLElement) {
	const result: ScrollContainer[] = [];
	const add = (element: Element) =>
		result.push({
			element,
			maxScrollTop: element.scrollHeight - element.clientHeight,
		});
	for (
		let current: HTMLElement | null = list;
		current && current !== document.body;
		current = current.parentElement
	) {
		const { overflowY, position } = getComputedStyle(current);
		if (
			current !== list &&
			(overflowY === "auto" || overflowY === "scroll") &&
			current.scrollHeight > current.clientHeight
		) {
			add(current);
		}
		if (position === "sticky" || position === "fixed") return result;
	}
	if (document.scrollingElement) add(document.scrollingElement);

	return result;
}

/** Returns whether the container scrolled. */
function scrollNearEdge(
	{ element, maxScrollTop }: ScrollContainer,
	pointerY: number,
) {
	const { top, bottom } =
		element === document.scrollingElement
			? { top: 0, bottom: window.innerHeight }
			: element.getBoundingClientRect();
	const edge = (bottom - top) * AUTO_SCROLL_EDGE_SHARE;
	const speed =
		pointerY < top + edge
			? -Math.min(1, (top + edge - pointerY) / edge)
			: pointerY > bottom - edge
				? Math.min(1, (pointerY - (bottom - edge)) / edge)
				: 0;
	if (speed === 0) return false;

	const before = element.scrollTop;
	element.scrollTop = Math.min(
		before + Math.round(speed * AUTO_SCROLL_MAX_SPEED_PX),
		Math.max(maxScrollTop, before),
	);

	return element.scrollTop !== before;
}
