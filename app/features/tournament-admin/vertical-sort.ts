/**
 * Reordering a vertical list by dragging, the Solid stand-in for the dnd-kit setup (`closestCenter`
 * collisions, `verticalListSortingStrategy`, `sortableKeyboardCoordinates`) of the seeding and bracket
 * order lists of the tournament admin pages. Items keep their place in the DOM while dragged and
 * move by transforms, the list only changes once the item is dropped.
 */
import type { JSX } from "@solidjs/web";
import { createSignal, onSettled } from "solid-js";
import {
	type ActivationConstraint,
	announcements,
	createDndAccessibility,
	type Point,
	SORT_TRANSITION,
	trackPointerDrag,
	transformToString,
} from "~/components/DragAndDrop";

const AUTO_SCROLL_EDGE_SHARE = 0.2;
const AUTO_SCROLL_MAX_SPEED_PX = 20;
const OVERLAY_Z_INDEX = 999;
const KEYBOARD_OVERLAY_TRANSITION = "transform 250ms ease";
/** dnd-kit's default drop animation of a `DragOverlay`: the preview moves into the item's new place. */
const DROP_ANIMATION_MS = 250;
const DROP_ANIMATION_TRANSITION = `transform ${DROP_ANIMATION_MS}ms ease`;
const FOCUSABLE = "a, button, input, select, textarea, [tabindex]";

interface Rect {
	top: number;
	left: number;
	width: number;
	height: number;
}

interface Drag<Id> {
	id: Id;
	ids: Id[];
	fromIndex: number;
	overIndex: number;
	/** Rects of the items in document coordinates when the drag started. */
	rects: Rect[];
	/** Rect of the dragged item in the viewport when the drag started. */
	startViewportRect: Rect;
	/** How far the dragged item moved, in document coordinates. */
	delta: Point;
	/** How far the pointer moved on screen, without scrolling. */
	pointerDelta: Point;
	isKeyboard: boolean;
	/** What had focus when a keyboard drag started, focus returns there as dnd-kit's `RestoreFocus` does. */
	keyboardTarget: EventTarget | null;
}

interface Drop<Id> {
	id: Id;
	startViewportRect: Rect;
	transform: Point;
	isAnimating: boolean;
}

/**
 * Drag state and handlers of a list ordered by `ids()`. Items register with `itemRef` and take
 * `itemStyle(id)`; a handle starts the drag with `onHandlePointerDown` / `onHandleKeyDown`.
 * `onDrop` gets the dragged item and the item whose place it takes.
 */
export function createVerticalSort<Id extends string | number>(args: {
	ids: () => Id[];
	onDrop: (activeId: Id, overId: Id) => void;
	onDragStart?: (id: Id) => void;
	/** Runs when a drag ends, dropped or cancelled. */
	onDragEnd?: () => void;
	/** The activation constraint of a drag started by the given pointer, none starts it at once. */
	activation?: (event: PointerEvent) => ActivationConstraint;
	/** The dragged item stays in its target place, `overlayStyle()` positions a preview under the pointer. */
	withOverlay?: boolean;
	/** The `id` the React build gave its `DndContext`. */
	contextId?: string;
	disabled?: () => boolean;
}) {
	const [drag, setDrag] = createSignal<Drag<Id> | null>(null);
	const [drop, setDrop] = createSignal<Drop<Id> | null>(null);
	// React's `style` stays as an empty attribute on the items once a drag has styled them
	const [hasDragged, setHasDragged] = createSignal(false);
	const accessibility = createDndAccessibility({ id: args.contextId });
	const itemElements = new Map<Id, HTMLElement>();
	// signal reads lag writes until the next flush, handlers read this one
	let latestDrag: Drag<Id> | null = null;
	let stopTracking: (() => void) | undefined;
	let stopAutoScroll: (() => void) | undefined;
	let stopKeyboard: (() => void) | undefined;
	let finishDrop: (() => void) | undefined;

	onSettled(() => () => {
		stopTracking?.();
		stopAutoScroll?.();
		stopKeyboard?.();
		finishDrop?.();
	});

	const writeDrag = (value: Drag<Id> | null) => {
		latestDrag = value;
		setDrag(value);
	};

	const start = (id: Id, keyboardEvent?: KeyboardEvent) => {
		finishDrop?.();
		const ids = args.ids();
		const fromIndex = ids.indexOf(id);
		if (fromIndex === -1) return false;

		const viewportRects = ids.map((itemId) =>
			toRect(itemElements.get(itemId)?.getBoundingClientRect()),
		);
		writeDrag({
			id,
			ids,
			fromIndex,
			overIndex: fromIndex,
			rects: viewportRects.map((rect) => ({
				...rect,
				top: rect.top + window.scrollY,
				left: rect.left + window.scrollX,
			})),
			startViewportRect: viewportRects[fromIndex],
			delta: { x: 0, y: 0 },
			pointerDelta: { x: 0, y: 0 },
			isKeyboard: keyboardEvent !== undefined,
			keyboardTarget: keyboardEvent?.target ?? null,
		});
		setHasDragged(true);
		// as dnd-kit's keyboard sensor: the window's keys drive the drag, the handle may lose focus (an invisible item)
		if (keyboardEvent) {
			const onKeyDown = (event: KeyboardEvent) => {
				// the starting key bubbles on to the window, the handle's listener being delegated to the document
				if (event !== keyboardEvent) onKeyboardDragKey(event);
			};
			window.addEventListener("keydown", onKeyDown);
			stopKeyboard = () => window.removeEventListener("keydown", onKeyDown);
		}
		args.onDragStart?.(id);
		accessibility.announce(announcements.dragStart(String(id)));

		return true;
	};

	const moveBy = (delta: Point, pointerDelta: Point) => {
		const current = latestDrag;
		if (!current) return;

		const overIndex = closestIndex(
			center(current.rects[current.fromIndex], delta),
			current.rects,
		);
		if (overIndex !== current.overIndex) {
			accessibility.announce(
				announcements.dragOver(
					String(current.id),
					String(current.ids[overIndex]),
				),
			);
		}
		writeDrag({ ...current, delta, pointerDelta, overIndex });
	};

	const finish = (shouldDrop: boolean) => {
		const current = latestDrag;
		stopAutoScroll?.();
		stopAutoScroll = undefined;
		stopKeyboard?.();
		stopKeyboard = undefined;
		writeDrag(null);
		if (!current) return;

		const overId = current.ids[current.overIndex];
		accessibility.announce(
			shouldDrop
				? announcements.dragEnd(String(current.id), String(overId))
				: announcements.dragCancel(String(current.id)),
		);
		if (shouldDrop && current.overIndex !== current.fromIndex) {
			args.onDrop(current.id, overId);
		}
		if (args.withOverlay) {
			// the item is hidden under the overlay until then
			animateDrop(current);
		} else {
			args.onDragEnd?.();
			if (current.isKeyboard) restoreFocus(current);
		}
	};

	/** The overlay moves into the item's place (measured once the list has rendered the drop) before the drag ends. */
	const animateDrop = (current: Drag<Id>) => {
		let frame = 0;
		let timeout: ReturnType<typeof setTimeout> | undefined;
		const end = () => {
			cancelAnimationFrame(frame);
			clearTimeout(timeout);
			finishDrop = undefined;
			setDrop(null);
			args.onDragEnd?.();
			if (current.isKeyboard) restoreFocus(current);
		};
		finishDrop = end;

		setDrop({
			id: current.id,
			startViewportRect: current.startViewportRect,
			transform: current.pointerDelta,
			isAnimating: false,
		});
		frame = requestAnimationFrame(() => {
			const rect = itemElements.get(current.id)?.getBoundingClientRect();
			if (!rect) return end();

			setDrop({
				id: current.id,
				startViewportRect: current.startViewportRect,
				transform: {
					x: rect.left - current.startViewportRect.left,
					y: rect.top - current.startViewportRect.top,
				},
				isAnimating: true,
			});
			timeout = setTimeout(end, DROP_ANIMATION_MS);
		});
	};

	const restoreFocus = (current: Drag<Id>) => {
		requestAnimationFrame(() => {
			if (document.activeElement === current.keyboardTarget) return;

			const element = itemElements.get(current.id);
			const target = element?.matches(FOCUSABLE)
				? element
				: element?.querySelector<HTMLElement>(FOCUSABLE);
			target?.focus();
		});
	};

	const onHandlePointerDown = (event: PointerEvent, id: Id) => {
		if (args.disabled?.() || latestDrag) return;

		const startScroll = { x: window.scrollX, y: window.scrollY };
		let pointerDelta: Point = { x: 0, y: 0 };
		let pointer: Point = { x: event.clientX, y: event.clientY };
		const update = () =>
			moveBy(
				{
					x: pointerDelta.x + window.scrollX - startScroll.x,
					y: pointerDelta.y + window.scrollY - startScroll.y,
				},
				pointerDelta,
			);

		stopTracking = trackPointerDrag(
			event,
			{
				onStart: (delta, point) => {
					if (!start(id)) return;
					pointerDelta = delta;
					pointer = point;
					update();
					stopAutoScroll = autoScrollDocument(() => pointer, update);
				},
				onMove: (delta, point) => {
					pointerDelta = delta;
					pointer = point;
					update();
				},
				onEnd: () => finish(true),
				onCancel: () => finish(false),
			},
			args.activation?.(event),
		);
	};

	const onHandleKeyDown = (event: KeyboardEvent, id: Id) => {
		if (args.disabled?.() || latestDrag) return;

		if (event.code === "Space" || event.code === "Enter") {
			event.preventDefault();
			start(id, event);
		}
	};

	const onKeyboardDragKey = (event: KeyboardEvent) => {
		const current = latestDrag;
		if (!current?.isKeyboard) return;

		if (event.code === "Space" || event.code === "Enter") {
			event.preventDefault();
			finish(true);
		} else if (event.code === "Escape") {
			event.preventDefault();
			finish(false);
		} else if (event.code === "ArrowDown" || event.code === "ArrowUp") {
			event.preventDefault();
			const overIndex = Math.min(
				Math.max(current.overIndex + (event.code === "ArrowDown" ? 1 : -1), 0),
				current.rects.length - 1,
			);
			const delta = {
				x: 0,
				y: current.rects[overIndex].top - current.rects[current.fromIndex].top,
			};
			moveBy(delta, delta);
		}
	};

	const transformOf = (id: Id): Point | null => {
		const current = drag();
		if (!current) return null;

		const index = current.ids.indexOf(id);
		if (index === -1) return null;
		if (index === current.fromIndex && !args.withOverlay) {
			return { x: 0, y: current.delta.y };
		}

		return sortingOffset(current, index);
	};

	const itemStyle = (id: Id): JSX.CSSProperties | undefined => {
		const current = drag();
		if (!current) {
			if (drop()?.id === id) return { opacity: 0 };
			return hasDragged() ? {} : undefined;
		}

		const isActive = current.id === id;

		return {
			transform: transformToString(transformOf(id)),
			transition:
				isActive && !current.isKeyboard && !args.withOverlay
					? undefined
					: SORT_TRANSITION,
		};
	};

	const overlayStyle = (): JSX.CSSProperties | undefined => {
		if (!args.withOverlay) return undefined;

		const current = drag();
		const dropping = current ? null : drop();
		const rect = current?.startViewportRect ?? dropping?.startViewportRect;
		if (!rect) return undefined;

		return {
			position: "fixed",
			"touch-action": "none",
			width: `${rect.width}px`,
			height: `${rect.height}px`,
			top: `${rect.top}px`,
			left: `${rect.left}px`,
			transform: transformToString(
				current ? current.pointerDelta : dropping!.transform,
			),
			transition: current
				? current.isKeyboard
					? KEYBOARD_OVERLAY_TRANSITION
					: undefined
				: dropping!.isAnimating
					? DROP_ANIMATION_TRANSITION
					: undefined,
			"z-index": OVERLAY_Z_INDEX,
		};
	};

	return {
		describedById: accessibility.describedById,
		Accessibility: accessibility.Markup,
		itemRef: (element: HTMLElement, id: Id) => {
			itemElements.set(id, element);
		},
		itemStyle,
		overlayStyle,
		activeId: () => drag()?.id ?? null,
		isDragging: (id: Id) => drag()?.id === id,
		onHandlePointerDown,
		onHandleKeyDown,
	};
}

function toRect(domRect: DOMRect | undefined): Rect {
	return {
		top: domRect?.top ?? 0,
		left: domRect?.left ?? 0,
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

function closestIndex(target: Point, rects: Rect[]) {
	let closest = 0;
	let closestDistance = Number.POSITIVE_INFINITY;
	for (const [index, rect] of rects.entries()) {
		const rectCenter = center(rect);
		const distance = Math.hypot(
			target.x - rectCenter.x,
			target.y - rectCenter.y,
		);
		if (distance < closestDistance) {
			closest = index;
			closestDistance = distance;
		}
	}

	return closest;
}

/** dnd-kit's `verticalListSortingStrategy`: the items between the dragged one and its target shift by its height. */
function sortingOffset<Id>(drag: Drag<Id>, index: number): Point {
	const { rects, fromIndex, overIndex } = drag;
	const active = rects[fromIndex];
	const over = rects[overIndex];

	if (index === fromIndex) {
		return {
			x: 0,
			y:
				fromIndex < overIndex
					? over.top + over.height - (active.top + active.height)
					: over.top - active.top,
		};
	}

	const gap = itemGap(rects, index, fromIndex);
	if (index > fromIndex && index <= overIndex) {
		return { x: 0, y: -active.height - gap };
	}
	if (index < fromIndex && index >= overIndex) {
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

/** Scrolls the page while the pointer is near the top or bottom edge of the viewport, as dnd-kit's auto scroll does. */
function autoScrollDocument(pointer: () => Point, onScroll: () => void) {
	let frame = requestAnimationFrame(function scroll() {
		const edge = window.innerHeight * AUTO_SCROLL_EDGE_SHARE;
		const { y } = pointer();
		const speed =
			y < edge
				? -Math.min(1, (edge - y) / edge)
				: y > window.innerHeight - edge
					? Math.min(1, (y - (window.innerHeight - edge)) / edge)
					: 0;
		if (speed !== 0) {
			const before = window.scrollY;
			window.scrollBy(0, Math.round(speed * AUTO_SCROLL_MAX_SPEED_PX));
			if (window.scrollY !== before) onScroll();
		}
		frame = requestAnimationFrame(scroll);
	});

	const onWindowScroll = () => onScroll();
	window.addEventListener("scroll", onWindowScroll, { passive: true });

	return () => {
		cancelAnimationFrame(frame);
		window.removeEventListener("scroll", onWindowScroll);
	};
}
