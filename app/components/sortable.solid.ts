/**
 * Reorderable lists for Solid: a pointer drag and a keyboard drag (space or enter picks an item up, the arrow
 * keys move it, space drops it and escape restores the order), in place of the React build's dnd-kit.
 */
import type { JSX } from "@solidjs/web";
import { createSignal, flush, onSettled } from "solid-js";

const DRAG_ACTIVATION_DISTANCE_PX = 4;
const SORT_TRANSITION = "transform 200ms ease";

/** dnd-kit's screen reader instructions, referenced by every drag handle's `aria-describedby`. */
export const SORTABLE_KEYBOARD_INSTRUCTIONS =
	"To pick up a draggable item, press the space bar. While dragging, use the arrow keys to move the item. Press space again to drop the item in its new position, or press escape to cancel.";

interface PointerDrag {
	itemId: number;
	fromIndex: number;
	overIndex: number;
	deltaY: number;
	/** Distance an item moves to make room, the dragged item's height plus the list gap. */
	step: number;
}

/**
 * Drag state and handlers of a vertical list ordered by `ids`; `onChange` gets the new order. Items register
 * with `itemRef`, the list with `listRef`, and take `itemStyle(index)` for the drag transforms.
 */
export function createSortable(args: {
	ids: () => number[];
	onChange: (ids: number[]) => void;
}) {
	const [pointerDrag, setPointerDrag] = createSignal<PointerDrag | null>(null);
	const [keyboardDragId, setKeyboardDragId] = createSignal<number | null>(null);
	const itemElements = new Map<number, HTMLElement>();
	let listElement: HTMLElement | undefined;
	let orderBeforeKeyboardDrag: number[] | null = null;
	// moving the focused item in the DOM blurs it, which must not end the keyboard drag
	let isMovingFocusedItem = false;
	let stopTracking: (() => void) | undefined;

	onSettled(() => () => stopTracking?.());

	const moved = (ids: number[], from: number, to: number) => {
		const next = [...ids];
		const [removed] = next.splice(from, 1);
		next.splice(to, 0, removed);
		return next;
	};

	const startPointerDrag = (event: PointerEvent, itemId: number) => {
		if (event.button !== 0) return;

		const ids = args.ids();
		const fromIndex = ids.indexOf(itemId);
		const element = itemElements.get(itemId);
		if (fromIndex === -1 || !element) return;

		const startY = event.clientY;
		const rects = ids.map(
			(id) =>
				itemElements.get(id)?.getBoundingClientRect() ??
				element.getBoundingClientRect(),
		);
		const gap = listElement
			? Number.parseFloat(getComputedStyle(listElement).rowGap) || 0
			: 0;
		const step = rects[fromIndex].height + gap;
		let isActive = false;

		const onMove = (moveEvent: PointerEvent) => {
			const deltaY = moveEvent.clientY - startY;
			if (!isActive && Math.abs(deltaY) < DRAG_ACTIVATION_DISTANCE_PX) return;
			isActive = true;
			moveEvent.preventDefault();

			const draggedCenter =
				rects[fromIndex].top + rects[fromIndex].height / 2 + deltaY;
			let overIndex = fromIndex;
			for (const [index, rect] of rects.entries()) {
				const midpoint = rect.top + rect.height / 2;
				if (index > fromIndex && draggedCenter > midpoint) overIndex = index;
				if (
					index < fromIndex &&
					draggedCenter < midpoint &&
					overIndex >= fromIndex
				) {
					overIndex = index;
				}
			}

			setPointerDrag({ itemId, fromIndex, overIndex, deltaY, step });
		};

		const finish = (shouldDrop: boolean) => {
			stopTracking?.();
			stopTracking = undefined;
			const drag = pointerDrag();
			setPointerDrag(null);
			if (!shouldDrop || !isActive || !drag) return;
			if (drag.overIndex !== drag.fromIndex) {
				args.onChange(moved(args.ids(), drag.fromIndex, drag.overIndex));
			}
		};

		const onUp = () => finish(true);
		const onCancel = () => finish(false);
		const onKey = (keyEvent: KeyboardEvent) => {
			if (keyEvent.key === "Escape") finish(false);
		};

		window.addEventListener("pointermove", onMove, { passive: false });
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", onCancel);
		window.addEventListener("keydown", onKey);
		stopTracking = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onCancel);
			window.removeEventListener("keydown", onKey);
		};
	};

	const handleKeyDown = (event: KeyboardEvent, itemId: number) => {
		const isPickedUp = keyboardDragId() === itemId;

		if (event.key === " " || event.key === "Enter") {
			event.preventDefault();
			if (isPickedUp) {
				dropKeyboardDrag();
			} else {
				orderBeforeKeyboardDrag = args.ids();
				setKeyboardDragId(itemId);
			}
			return;
		}

		if (!isPickedUp) return;

		if (event.key === "Escape") {
			event.preventDefault();
			if (orderBeforeKeyboardDrag) args.onChange(orderBeforeKeyboardDrag);
			dropKeyboardDrag();
			return;
		}

		const direction =
			event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
		if (direction === 0) return;
		event.preventDefault();

		const ids = args.ids();
		const from = ids.indexOf(itemId);
		const to = from + direction;
		if (from === -1 || to < 0 || to >= ids.length) return;

		const handle = event.currentTarget as HTMLElement;
		isMovingFocusedItem = true;
		args.onChange(moved(ids, from, to));
		flush();
		handle.focus();
		isMovingFocusedItem = false;
	};

	const handleBlur = () => {
		if (!isMovingFocusedItem) dropKeyboardDrag();
	};

	const dropKeyboardDrag = () => {
		orderBeforeKeyboardDrag = null;
		setKeyboardDragId(null);
	};

	const itemStyle = (index: number): JSX.CSSProperties | undefined => {
		const drag = pointerDrag();
		if (!drag) return undefined;

		if (index === drag.fromIndex) {
			return { transform: `translate3d(0px, ${drag.deltaY}px, 0)` };
		}

		const shift =
			drag.fromIndex < index && index <= drag.overIndex
				? -drag.step
				: drag.overIndex <= index && index < drag.fromIndex
					? drag.step
					: 0;

		return {
			transform: `translate3d(0px, ${shift}px, 0)`,
			transition: SORT_TRANSITION,
		};
	};

	return {
		listRef: (element: HTMLElement) => {
			listElement = element;
		},
		itemRef: (element: HTMLElement, itemId: number) => {
			itemElements.set(itemId, element);
		},
		itemStyle,
		isDragging: (itemId: number) =>
			pointerDrag()?.itemId === itemId || keyboardDragId() === itemId,
		startPointerDrag,
		handleKeyDown,
		handleBlur,
	};
}
