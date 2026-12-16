/**
 * Drag to reorder for the widget editor and the game badge picker, in place of the React build's dnd-kit. The
 * dragged item's center picks the closest item of the list as the drop target (measured afresh as the page
 * scrolls), the other items make room for it and nearby scroll containers auto scroll near their edges.
 * A vertical list can leave the dragged item in place as a placeholder while a preview follows the pointer
 * (dnd-kit's `DragOverlay`); a grid moves the dragged item itself and also reorders with the keyboard.
 */
import type { JSX } from "@solidjs/web";
import { createSignal, createUniqueId, flush, onSettled, Show } from "solid-js";
import { useHydrated } from "~/hooks/useHydrated";

const SORT_TRANSITION = "transform 250ms ease";
/** What dnd-kit's `useSortable` leaves on an item at rest. */
const RESTING_TRANSITION = "transform 0ms linear";
const AUTO_SCROLL_EDGE_SHARE = 0.2;
const AUTO_SCROLL_MAX_SPEED_PX = 20;
const OVERLAY_Z_INDEX = 999;
const KEYBOARD_INSTRUCTIONS =
	"To pick up a draggable item, press the space bar. While dragging, use the arrow keys to move the item. Press space again to drop the item in its new position, or press escape to cancel.";
const LIVE_REGION_STYLE: JSX.CSSProperties = {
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
};

interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

interface Point {
	x: number;
	y: number;
}

interface PointerDrag<Id extends string> {
	id: Id;
	ids: Id[];
	fromIndex: number;
	overIndex: number;
	startRects: Rect[];
	pointerDelta: Point;
	/** How far the items moved on screen since the drag started, by scrolling. */
	listShift: Point;
}

/**
 * Drag state and handlers of a list ordered by `ids`. `onMove` gets the dragged item and the item whose place it
 * takes. The list registers with `listRef`, items with `itemRef` and take `itemStyle(id)` for the drag transforms.
 */
export function createDragSort<Id extends string>(args: {
	ids: () => Id[];
	onMove: (activeId: Id, overId: Id) => void;
	onDragStart?: (id: Id) => void;
	layout: "vertical-list" | "grid";
	/** The dragged item stays in its target place, `overlayStyle()` positions a preview under the pointer. */
	withOverlay?: boolean;
	/** Whether the page itself may auto scroll during a drag, by default it may. */
	canScrollDocument?: () => boolean;
	/** Shared by lists that are one dnd-kit `DndContext` in React, which render a single `Accessibility`. */
	instanceId?: string;
}) {
	const [pointerDrag, setPointerDrag] = createSignal<PointerDrag<Id> | null>(
		null,
	);
	const [keyboardDragId, setKeyboardDragId] = createSignal<Id | null>(null);
	const itemElements = new Map<Id, HTMLElement>();
	let listElement: HTMLElement | undefined;
	let keyboardDragFromIndex: number | null = null;
	// moving the focused item in the DOM blurs it, which must not end the keyboard drag
	let isMovingFocusedItem = false;
	let stopTracking: (() => void) | undefined;

	onSettled(() => () => stopTracking?.());

	const startPointerDrag = (event: PointerEvent, id: Id) => {
		if (event.button !== 0 || !event.isPrimary || pointerDrag()) return;

		const ids = args.ids();
		const fromIndex = ids.indexOf(id);
		if (fromIndex === -1 || !listElement) return;

		const list = listElement;
		const startRects = ids.map((itemId) =>
			toRect(itemElements.get(itemId)?.getBoundingClientRect()),
		);
		const listStart = list.getBoundingClientRect();
		const pointerStart = { x: event.clientX, y: event.clientY };
		let pointer = pointerStart;
		let drag: PointerDrag<Id> = {
			id,
			ids,
			fromIndex,
			overIndex: fromIndex,
			startRects,
			pointerDelta: { x: 0, y: 0 },
			listShift: { x: 0, y: 0 },
		};

		const update = () => {
			const listNow = list.getBoundingClientRect();
			const pointerDelta = {
				x: pointer.x - pointerStart.x,
				y: pointer.y - pointerStart.y,
			};
			const listShift = {
				x: listNow.left - listStart.left,
				y: listNow.top - listStart.top,
			};
			drag = {
				...drag,
				pointerDelta,
				listShift,
				overIndex: closestIndex({
					target: center(startRects[fromIndex], pointerDelta),
					rects: startRects,
					shift: listShift,
				}),
			};
			setPointerDrag(drag);
		};

		const onMove = (moveEvent: PointerEvent) => {
			if (moveEvent.cancelable) moveEvent.preventDefault();
			pointer = { x: moveEvent.clientX, y: moveEvent.clientY };
			update();
		};

		let frame = requestAnimationFrame(function autoScroll() {
			if (
				scrollNearEdge({
					from: list,
					pointer,
					canScrollDocument: args.canScrollDocument?.() ?? true,
				})
			) {
				update();
			}
			frame = requestAnimationFrame(autoScroll);
		});

		const finish = (shouldDrop: boolean) => {
			stopTracking?.();
			stopTracking = undefined;
			setPointerDrag(null);
			if (!shouldDrop || drag.overIndex === drag.fromIndex) return;
			args.onMove(drag.id, drag.ids[drag.overIndex]);
		};

		const onUp = () => finish(true);
		const onCancel = () => finish(false);
		const onKey = (keyEvent: KeyboardEvent) => {
			if (keyEvent.key === "Escape") finish(false);
		};

		// a native drag of e.g. an image would cancel the pointer events
		const preventNativeDrag = (dragEvent: DragEvent) =>
			dragEvent.preventDefault();

		window.addEventListener("pointermove", onMove, { passive: false });
		window.addEventListener("dragstart", preventNativeDrag);
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", onCancel);
		window.addEventListener("keydown", onKey);
		window.addEventListener("scroll", update, { capture: true, passive: true });
		stopTracking = () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("dragstart", preventNativeDrag);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onCancel);
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("scroll", update, { capture: true });
		};

		setPointerDrag(drag);
		args.onDragStart?.(id);
	};

	const handleKeyDown = (event: KeyboardEvent, id: Id) => {
		const isPickedUp = keyboardDragId() === id;

		if (event.key === " " || event.key === "Enter") {
			event.preventDefault();
			if (isPickedUp) {
				dropKeyboardDrag();
			} else if (!pointerDrag()) {
				keyboardDragFromIndex = args.ids().indexOf(id);
				setKeyboardDragId(() => id);
				args.onDragStart?.(id);
			}
			return;
		}

		if (!isPickedUp) return;

		if (event.key === "Escape") {
			event.preventDefault();
			const ids = args.ids();
			const restoreTo =
				keyboardDragFromIndex === null ? undefined : ids[keyboardDragFromIndex];
			if (restoreTo && restoreTo !== id) {
				moveKeepingFocus(event, id, restoreTo);
			}
			dropKeyboardDrag();
			return;
		}

		const direction = KEYBOARD_DIRECTIONS[event.key];
		if (!direction) return;
		event.preventDefault();

		const ids = args.ids();
		const rects = ids.map((itemId) =>
			toRect(itemElements.get(itemId)?.getBoundingClientRect()),
		);
		const fromIndex = ids.indexOf(id);
		if (fromIndex === -1) return;

		const targetIndex = closestIndexInDirection({
			from: rects[fromIndex],
			rects,
			direction:
				args.layout === "vertical-list" ? { x: 0, y: direction.y } : direction,
		});
		if (targetIndex === null) return;

		moveKeepingFocus(event, id, ids[targetIndex]);
	};

	const moveKeepingFocus = (event: KeyboardEvent, id: Id, overId: Id) => {
		const handle = event.currentTarget as HTMLElement;
		isMovingFocusedItem = true;
		args.onMove(id, overId);
		flush();
		handle.focus();
		isMovingFocusedItem = false;
	};

	const handleBlur = () => {
		if (!isMovingFocusedItem) dropKeyboardDrag();
	};

	const dropKeyboardDrag = () => {
		keyboardDragFromIndex = null;
		setKeyboardDragId(null);
	};

	const itemStyle = (id: Id): JSX.CSSProperties | undefined => {
		const drag = pointerDrag();
		if (!drag) return { transition: RESTING_TRANSITION };

		const index = drag.ids.indexOf(id);
		if (index === -1) return { transition: RESTING_TRANSITION };

		if (index === drag.fromIndex && !args.withOverlay) {
			return {
				transform: translate({
					x: drag.pointerDelta.x - drag.listShift.x,
					y: drag.pointerDelta.y - drag.listShift.y,
				}),
			};
		}

		const offset =
			args.layout === "vertical-list"
				? verticalListOffset(drag, index)
				: gridOffset(drag, index);

		return { transform: translate(offset), transition: SORT_TRANSITION };
	};

	const overlayStyle = (): JSX.CSSProperties | undefined => {
		const drag = pointerDrag();
		if (!drag || !args.withOverlay) return undefined;

		const rect = drag.startRects[drag.fromIndex];

		return {
			position: "fixed",
			top: `${rect.top}px`,
			left: `${rect.left}px`,
			width: `${rect.width}px`,
			height: `${rect.height}px`,
			transform: translate(drag.pointerDelta),
			"box-sizing": "border-box",
			"touch-action": "none",
			"z-index": OVERLAY_Z_INDEX,
		};
	};

	const instanceId = args.instanceId ?? createUniqueId();
	const describedById = `DndDescribedBy-${instanceId}`;

	/** The screen reader instructions items point to with `aria-describedby` and a live region, rendered where dnd-kit's `DndContext` renders them once mounted. */
	function Accessibility() {
		const isHydrated = useHydrated();

		return (
			<Show when={isHydrated()}>
				<div id={describedById} style={{ display: "none" }}>
					{KEYBOARD_INSTRUCTIONS}
				</div>
				<div
					id={`DndLiveRegion-${instanceId}`}
					role="status"
					aria-live="assertive"
					aria-atomic="true"
					style={LIVE_REGION_STYLE}
				/>
			</Show>
		);
	}

	return {
		describedById,
		Accessibility,
		listRef: (element: HTMLElement) => {
			listElement = element;
		},
		itemRef: (element: HTMLElement, id: Id) => {
			itemElements.set(id, element);
		},
		itemStyle,
		overlayStyle,
		draggedId: () => pointerDrag()?.id ?? null,
		isDragging: (id: Id) => pointerDrag()?.id === id || keyboardDragId() === id,
		startPointerDrag,
		handleKeyDown,
		handleBlur,
	};
}

const KEYBOARD_DIRECTIONS: Record<string, Point | undefined> = {
	ArrowUp: { x: 0, y: -1 },
	ArrowDown: { x: 0, y: 1 },
	ArrowLeft: { x: -1, y: 0 },
	ArrowRight: { x: 1, y: 0 },
};

function toRect(domRect: DOMRect | undefined): Rect {
	return {
		left: domRect?.left ?? 0,
		top: domRect?.top ?? 0,
		width: domRect?.width ?? 0,
		height: domRect?.height ?? 0,
	};
}

function center(rect: Rect, offset: Point = { x: 0, y: 0 }): Point {
	return {
		x: rect.left + rect.width / 2 + offset.x,
		y: rect.top + rect.height / 2 + offset.y,
	};
}

function distance(a: Point, b: Point) {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

function closestIndex(args: { target: Point; rects: Rect[]; shift: Point }) {
	let closest = 0;
	let closestDistance = Number.POSITIVE_INFINITY;
	for (const [index, rect] of args.rects.entries()) {
		const itemDistance = distance(args.target, center(rect, args.shift));
		if (itemDistance < closestDistance) {
			closest = index;
			closestDistance = itemDistance;
		}
	}

	return closest;
}

function closestIndexInDirection(args: {
	from: Rect;
	rects: Rect[];
	direction: Point;
}) {
	const fromCenter = center(args.from);
	let closest: number | null = null;
	let closestDistance = Number.POSITIVE_INFINITY;
	for (const [index, rect] of args.rects.entries()) {
		const rectCenter = center(rect);
		const isInDirection =
			(args.direction.x === 0 ||
				Math.sign(rectCenter.x - fromCenter.x) === args.direction.x) &&
			(args.direction.y === 0 ||
				Math.sign(rectCenter.y - fromCenter.y) === args.direction.y) &&
			(rectCenter.x !== fromCenter.x || rectCenter.y !== fromCenter.y);
		if (!isInDirection) continue;

		const itemDistance = distance(fromCenter, rectCenter);
		if (itemDistance < closestDistance) {
			closest = index;
			closestDistance = itemDistance;
		}
	}

	return closest;
}

/** dnd-kit's `verticalListSortingStrategy`: the items between the dragged one and its target shift by its height. */
function verticalListOffset<Id extends string>(
	drag: PointerDrag<Id>,
	index: number,
): Point {
	const rects = drag.startRects;
	const active = rects[drag.fromIndex];
	const over = rects[drag.overIndex];

	if (index === drag.fromIndex) {
		return {
			x: 0,
			y:
				drag.fromIndex < drag.overIndex
					? over.top + over.height - (active.top + active.height)
					: over.top - active.top,
		};
	}

	const gap = itemGap(rects, index, drag.fromIndex);
	if (index > drag.fromIndex && index <= drag.overIndex) {
		return { x: 0, y: -active.height - gap };
	}
	if (index < drag.fromIndex && index >= drag.overIndex) {
		return { x: 0, y: active.height + gap };
	}

	return { x: 0, y: 0 };
}

function itemGap(rects: Rect[], index: number, activeIndex: number) {
	const current = rects[index];
	const previous = rects[index - 1];
	const next = rects[index + 1];
	const gapBefore = previous
		? current.top - (previous.top + previous.height)
		: null;
	const gapAfter = next ? next.top - (current.top + current.height) : null;

	return (
		(activeIndex < index ? (gapBefore ?? gapAfter) : (gapAfter ?? gapBefore)) ??
		0
	);
}

/** dnd-kit's `rectSortingStrategy`: every item moves to the place it takes in the new order. */
function gridOffset<Id extends string>(
	drag: PointerDrag<Id>,
	index: number,
): Point {
	const newRects = [...drag.startRects];
	const [moved] = newRects.splice(drag.overIndex, 1);
	newRects.splice(drag.fromIndex, 0, moved);

	const oldRect = drag.startRects[index];
	const newRect = newRects[index];

	return { x: newRect.left - oldRect.left, y: newRect.top - oldRect.top };
}

function translate(offset: Point) {
	return `translate3d(${offset.x}px, ${offset.y}px, 0)`;
}

/** Scrolls the closest scroll container the pointer is near an edge of, returns whether anything scrolled. */
function scrollNearEdge(args: {
	from: HTMLElement;
	pointer: Point;
	canScrollDocument: boolean;
}) {
	for (const container of scrollContainers(args.from, args.canScrollDocument)) {
		const isDocument = container === document.scrollingElement;
		const bounds = isDocument
			? { top: 0, bottom: window.innerHeight }
			: container.getBoundingClientRect();
		const edge = (bounds.bottom - bounds.top) * AUTO_SCROLL_EDGE_SHARE;
		const maxScrollTop = container.scrollHeight - container.clientHeight;

		const speed =
			args.pointer.y < bounds.top + edge && container.scrollTop > 0
				? -Math.min(1, (bounds.top + edge - args.pointer.y) / edge)
				: args.pointer.y > bounds.bottom - edge &&
						container.scrollTop < maxScrollTop
					? Math.min(1, (args.pointer.y - (bounds.bottom - edge)) / edge)
					: 0;
		if (speed === 0) continue;

		container.scrollBy(0, Math.round(speed * AUTO_SCROLL_MAX_SPEED_PX));
		return true;
	}

	return false;
}

function scrollContainers(from: HTMLElement, canScrollDocument: boolean) {
	const result: Element[] = [];
	for (
		let current = from.parentElement;
		current &&
		current !== document.body &&
		current !== document.documentElement;
		current = current.parentElement
	) {
		const overflowY = getComputedStyle(current).overflowY;
		if (
			(overflowY === "auto" || overflowY === "scroll") &&
			current.scrollHeight > current.clientHeight
		) {
			result.push(current);
		}
	}
	if (canScrollDocument && document.scrollingElement) {
		result.push(document.scrollingElement);
	}

	return result;
}
