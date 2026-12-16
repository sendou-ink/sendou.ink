/**
 * Drag and drop of the tier list maker, the Solid stand-in for its dnd-kit setup: items are dragged
 * between the pool and the tiers (and sorted within a tier), tier rows by their handle. One drag context
 * shared by both kinds, each colliding only with its own kind of target, as the React page's
 * `tierAwareCollisionDetection` did.
 */

import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import {
	type Accessor,
	createContext,
	createMemo,
	createSignal,
	onSettled,
	Show,
	useContext,
} from "solid-js";
import {
	announcements,
	createDndAccessibility,
	IDLE_SORTABLE_TRANSITION,
	type Point,
	SORT_TRANSITION,
	trackPointerDrag,
} from "~/components/DragAndDrop";
import { arrayMove } from "~/utils/arrays";
import { useTierListState } from "./contexts/TierListContext";
import * as DragIds from "./core/DragIds";

const PICK_UP_VIBRATION_MS = 10;
const MOUSE_ACTIVATION_DISTANCE_PX = 4;
const TOUCH_HOLD_MS = 150;
/** Kept under the distance browsers wait for before they start to scroll. */
const TOUCH_MOVE_PX = 8;
/** How far a pool item has to be moved before a tier takes it: let go sooner it stays in the pool, as the docked pool has slid away by then and the tier uncovered under the finger is not where the item was headed. */
const POOL_ITEM_MIN_TRAVEL_PX = 48;
/** dnd-kit eases its overlay between the spots a keyboard drag jumps to. */
const KEYBOARD_OVERLAY_TRANSITION = "transform 250ms ease";
const AUTO_SCROLL_EDGE_SHARE = 0.2;
const AUTO_SCROLL_MAX_PX_PER_FRAME = 20;

export interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
	right: number;
	bottom: number;
}

interface ActiveDrag {
	id: string;
	isTierDrag: boolean;
	/** An item picked up from the pool, as `isPlacingFromPool` of the state. */
	isPlacingFromPool: boolean;
	isKeyboard: boolean;
	initialRect: Rect;
}

interface TierListDnd {
	describedById: string;
	activeId: Accessor<string | null>;
	overId: Accessor<string | null>;
	/** The dragged item's preview: where it started and how far it has moved. */
	overlay: Accessor<{
		id: string;
		rect: Rect;
		delta: Point;
		isKeyboard: boolean;
	} | null>;
	/** A sortable (item or tier row) by its drag id; `isDroppable` makes it a drop target too. Returns its removal. */
	registerSortable: (
		id: string,
		element: HTMLElement,
		options: { isDroppable: boolean },
	) => () => void;
	/** A drop zone (a tier's items, the pool). Returns its removal. */
	registerDroppable: (id: string, element: HTMLElement) => () => void;
	/** The tiers and their add button, past the end of which the page doesn't scroll. Returns its removal. */
	registerTierList: (element: HTMLElement) => () => void;
	/** `touchActionSource` tells by its `touch-action` which way a touch scrolls instead of picking up. */
	startPointerDrag: (
		event: PointerEvent,
		id: string,
		touchActionSource: HTMLElement,
	) => void;
	handleKeyDown: (event: KeyboardEvent, id: string) => void;
	transformOf: (id: string) => Point | null;
	/** Pool items sit outside a sortable list, so they rest without a transition. */
	transitionOf: (
		id: string,
		options?: { isInPool?: boolean },
	) => string | undefined;
}

const TierListDndContext = createContext<TierListDnd>();

/** The drag and drop of the tier list maker, see {@link TierListDndProvider}. */
export function useTierListDnd() {
	return useContext(TierListDndContext);
}

/** Runs the drags of the tier list; renders the drag preview and dnd-kit's screen reader markup after its children. */
export function TierListDndProvider(props: {
	children: JSX.Element;
	renderOverlay: (itemId: string) => JSX.Element;
}) {
	const tierList = useTierListState();
	const accessibility = createDndAccessibility();
	const sortables = new Map<string, HTMLElement>();
	const droppables = new Map<string, HTMLElement>();
	const droppableSortableIds = new Set<string>();
	let tierListElement: HTMLElement | null = null;

	const [active, setActive] = createSignal<ActiveDrag | null>(null);
	const [delta, setDelta] = createSignal<Point>({ x: 0, y: 0 });
	const [overId, setOverId] = createSignal<string | null>(null);
	const [rects, setRects] = createSignal<Map<string, Rect>>(new Map());

	// plain copies of the drag for the handlers, as signal reads lag their writes until the next flush
	let drag: ActiveDrag | null = null;
	let dragDelta: Point = { x: 0, y: 0 };
	let dragPointer: Point | null = null;
	let dragOverId: string | null = null;
	let stopPointerTracking: (() => void) | undefined;
	let autoScrollFrame: number | undefined;

	onSettled(() => () => {
		stopPointerTracking?.();
		stopAutoScroll();
	});

	const isUnplacedPoolItem = () => {
		const item = drag ? DragIds.parseItemId(drag.id) : null;

		return (
			Boolean(drag?.isPlacingFromPool) &&
			item !== null &&
			tierList.params.state.tierOf(item) === null
		);
	};

	const measure = () => {
		const measured = new Map<string, Rect>();
		for (const [id, element] of sortables) {
			measured.set(id, layoutRect(element));
		}
		for (const [id, element] of droppables) {
			measured.set(id, layoutRect(element));
		}
		setRects(measured);

		return measured;
	};

	const collisionRect = () => {
		if (!drag) return null;

		return translate(drag.initialRect, {
			x: drag.isTierDrag ? 0 : dragDelta.x,
			y: dragDelta.y,
		});
	};

	const detectOver = (measured: Map<string, Rect>): string | null => {
		const current = drag;
		const rect = collisionRect();
		if (!current || !rect) return null;

		const candidates = [...measured.entries()]
			.filter(
				([id]) =>
					id !== DragIds.POOL_ID &&
					(droppables.has(id) || droppableSortableIds.has(id)) &&
					(DragIds.tierIdFromSortableId(id) !== null) === current.isTierDrag,
			)
			.map(([id, candidateRect]) => ({ id, rect: candidateRect }));

		if (current.isTierDrag) return closestCenter(rect, candidates);

		const poolElement = droppables.get(DragIds.POOL_ID);
		if (
			(dragPointer &&
				poolElement &&
				takesPointer(poolElement) &&
				isPointWithin(dragPointer, poolElement.getBoundingClientRect())) ||
			(isUnplacedPoolItem() &&
				Math.hypot(dragDelta.x, dragDelta.y) < POOL_ITEM_MIN_TRAVEL_PX)
		) {
			return DragIds.POOL_ID;
		}

		// dnd-kit has no pointer for a keyboard drag, so its pointer based detection finds nothing to drop on
		const pointer = dragPointer;
		if (!pointer) return null;

		const pointerCollisions = R.sortBy(
			candidates.filter((candidate) => isPointWithin(pointer, candidate.rect)),
			(candidate) => cornersDistance(pointer, candidate.rect),
		);

		// gaps between items would otherwise resolve to the tier itself, snapping the sort preview back
		const tierZone = pointerCollisions.find((collision) =>
			collision.id.startsWith("tier-"),
		);
		if (!tierZone) return pointerCollisions[0]?.id ?? null;

		const itemsInTierZone = candidates.filter(
			(candidate) =>
				candidate.id !== tierZone.id &&
				isRectCenterWithin(candidate.rect, tierZone.rect),
		);
		if (itemsInTierZone.length === 0) return tierZone.id;

		// closest center alone would pick an item of the line above when the pointer is on the last line's empty end
		const itemsOnPointerLine = itemsOnLineNearestTo(pointer.y, itemsInTierZone);
		const lastItem = R.firstBy(
			itemsInTierZone,
			[(candidate) => candidate.rect.top, "desc"],
			[(candidate) => candidate.rect.left, "desc"],
		)!;
		const isPastLastItem =
			itemsOnPointerLine.includes(lastItem) && pointer.x > lastItem.rect.right;

		if (isPastLastItem) {
			const isActiveInTierZone = itemsInTierZone.some(
				(candidate) => candidate.id === current.id,
			);
			return isActiveInTierZone ? lastItem.id : tierZone.id;
		}

		return closestCenter(rect, itemsOnPointerLine);
	};

	const updateOver = () => {
		const current = drag;
		if (!current) return;

		const measured = measure();
		const nextOverId = detectOver(measured);
		if (nextOverId === dragOverId) return;

		dragOverId = nextOverId;
		setOverId(nextOverId);
		accessibility.announce(announcements.dragOver(current.id, nextOverId));

		const overRect = nextOverId ? measured.get(nextOverId) : undefined;
		const rect = collisionRect();
		tierList.handleDragOver({
			activeId: current.id,
			overId: nextOverId,
			insertAfterOverItem:
				rect && overRect ? rect.left + rect.width / 2 > overRect.right : false,
		});
	};

	const start = (
		id: string,
		node: HTMLElement,
		{ isKeyboard }: { isKeyboard: boolean },
	) => {
		const item = DragIds.parseItemId(id);
		const started: ActiveDrag = {
			id,
			isTierDrag: DragIds.tierIdFromSortableId(id) !== null,
			isPlacingFromPool:
				item !== null && tierList.params.state.tierOf(item) === null,
			isKeyboard,
			initialRect: layoutRect(node),
		};
		drag = started;
		dragDelta = { x: 0, y: 0 };
		dragOverId = null;
		setActive(started);
		setDelta(dragDelta);
		setOverId(null);
		accessibility.announce(announcements.dragStart(id));
		tierList.handleDragStart(id);
		updateOver();
	};

	const move = (nextDelta: Point, pointer: Point | null) => {
		if (!drag) return;

		dragDelta = nextDelta;
		dragPointer = pointer;
		setDelta(nextDelta);
		updateOver();
	};

	const finish = (outcome: "end" | "cancel") => {
		const current = drag;
		const finalOverId = dragOverId;
		drag = null;
		dragPointer = null;
		dragOverId = null;
		stopAutoScroll();
		setActive(null);
		setOverId(null);
		setDelta({ x: 0, y: 0 });
		if (!current) return;

		if (outcome === "cancel") {
			accessibility.announce(announcements.dragCancel(current.id));
			tierList.handleDragCancel();
			return;
		}

		accessibility.announce(announcements.dragEnd(current.id, finalOverId));
		tierList.handleDragEnd({ activeId: current.id, overId: finalOverId });
	};

	const autoScroll = () => {
		autoScrollFrame = undefined;
		if (!drag || !dragPointer) return;

		autoScrollFrame = requestAnimationFrame(autoScroll);
		// the docked pool sits where the page scrolls from: an item picked up there or brought back to it would run the page down
		// past the end of the tiers there is only the page footer to scroll to
		if (
			isUnplacedPoolItem() ||
			dragOverId === DragIds.POOL_ID ||
			isPastEndOf(tierListElement, collisionRect())
		) {
			return;
		}

		const edge = window.innerHeight * AUTO_SCROLL_EDGE_SHARE;
		const speed =
			dragPointer.y < edge
				? -(1 - dragPointer.y / edge)
				: dragPointer.y > window.innerHeight - edge
					? 1 - (window.innerHeight - dragPointer.y) / edge
					: 0;
		if (speed !== 0) {
			window.scrollBy(0, speed * AUTO_SCROLL_MAX_PX_PER_FRAME);
			updateOver();
		}
	};

	const stopAutoScroll = () => {
		if (autoScrollFrame !== undefined) cancelAnimationFrame(autoScrollFrame);
		autoScrollFrame = undefined;
	};

	const startPointerDrag = (
		event: PointerEvent,
		id: string,
		touchActionSource: HTMLElement,
	) => {
		const node = sortables.get(id) ?? touchActionSource;
		const isTouch = event.pointerType === "touch";

		stopPointerTracking = trackPointerDrag(
			event,
			{
				onStart: (startDelta, point) => {
					if (isTouch) navigator.vibrate?.(PICK_UP_VIBRATION_MS);
					dragPointer = point;
					start(id, node, { isKeyboard: false });
					move(startDelta, point);
					autoScrollFrame ??= requestAnimationFrame(autoScroll);
				},
				onMove: (moveDelta, point) => move(moveDelta, point),
				onEnd: () => finish("end"),
				onCancel: () => finish("cancel"),
			},
			isTouch
				? touchActivation(getComputedStyle(touchActionSource).touchAction)
				: { distance: MOUSE_ACTIVATION_DISTANCE_PX },
		);
	};

	const handleKeyDown = (event: KeyboardEvent, id: string) => {
		const current = drag;

		if (!current) {
			if (event.code === "Space" || event.code === "Enter") {
				event.preventDefault();
				const node = sortables.get(id);
				if (node) start(id, node, { isKeyboard: true });
			}
			return;
		}
		if (current.id !== id || !current.isKeyboard) return;

		if (event.code === "Space" || event.code === "Enter") {
			event.preventDefault();
			finish("end");
			return;
		}
		if (event.code === "Escape") {
			event.preventDefault();
			finish("cancel");
			return;
		}

		const target = keyboardTarget(current, event.code);
		if (!target) return;

		event.preventDefault();
		move(
			{
				x: target.left - current.initialRect.left,
				y: target.top - current.initialRect.top,
			},
			null,
		);
	};

	/** The neighbouring drop target in the arrow key's direction: the next tier row, item or tier. */
	const keyboardTarget = (current: ActiveDrag, code: string) => {
		const direction =
			code === "ArrowUp"
				? { x: 0, y: -1 }
				: code === "ArrowDown"
					? { x: 0, y: 1 }
					: code === "ArrowLeft"
						? { x: -1, y: 0 }
						: code === "ArrowRight"
							? { x: 1, y: 0 }
							: null;
		if (!direction) return null;

		const measured = measure();
		const from = translate(current.initialRect, dragDelta);
		const fromCenter = rectCenter(from);
		const candidates = [...measured.entries()].filter(
			([id]) =>
				id !== current.id &&
				id !== DragIds.POOL_ID &&
				(droppables.has(id) || droppableSortableIds.has(id)) &&
				(DragIds.tierIdFromSortableId(id) !== null) === current.isTierDrag,
		);

		return (
			R.firstBy(
				candidates
					.map(([, rect]) => rect)
					.filter((rect) => {
						const center = rectCenter(rect);
						const along =
							(center.x - fromCenter.x) * direction.x +
							(center.y - fromCenter.y) * direction.y;
						return along > 1;
					}),
				(rect) => {
					const center = rectCenter(rect);
					return Math.hypot(center.x - fromCenter.x, center.y - fromCenter.y);
				},
			) ?? null
		);
	};

	const activeId = () => active()?.id ?? null;

	/** Where every sortable is displaced while sorting, as dnd-kit's strategies place them. */
	const transforms = createMemo(
		() => {
			const current = active();
			const over = overId();
			const result = new Map<string, Point>();
			if (!current || !over) return result;

			const measured = rects();
			const state = tierList.params.state;

			if (current.isTierDrag) {
				const ids = state.tiers.map((tier) => DragIds.tierSortableId(tier.id));
				const activeIndex = ids.indexOf(current.id);
				const overIndex = ids.indexOf(over);
				if (activeIndex === -1 || overIndex === -1) return result;

				const tierRects = ids.map((id) => measured.get(id));
				const activeRect = tierRects[activeIndex];
				if (!activeRect) return result;

				for (const [index, id] of ids.entries()) {
					if (index === activeIndex) {
						result.set(id, { x: 0, y: delta().y });
						continue;
					}
					const gap = verticalGap(tierRects, index, activeIndex);
					if (index > activeIndex && index <= overIndex) {
						result.set(id, { x: 0, y: -activeRect.height - gap });
					} else if (index < activeIndex && index >= overIndex) {
						result.set(id, { x: 0, y: activeRect.height + gap });
					} else {
						result.set(id, { x: 0, y: 0 });
					}
				}

				return result;
			}

			for (const tier of state.tiers) {
				const ids = state.itemsIn(tier.id).map(DragIds.itemId);
				const activeIndex = ids.indexOf(current.id);
				const overIndex = ids.indexOf(over);
				if (activeIndex === -1 || overIndex === -1) continue;

				const itemRects = ids.map((id) => measured.get(id));
				const sortedRects = arrayMove(itemRects, overIndex, activeIndex);
				for (const [index, id] of ids.entries()) {
					const oldRect = itemRects[index];
					const newRect = sortedRects[index];
					if (!oldRect || !newRect) continue;
					result.set(id, {
						x: newRect.left - oldRect.left,
						y: newRect.top - oldRect.top,
					});
				}
			}

			return result;
		},
		{ equals: isSameTransforms },
	);

	const transformOf = (id: string) => transforms().get(id) ?? null;

	const transitionOf = (id: string, options?: { isInPool?: boolean }) => {
		const current = active();
		if (!current)
			return options?.isInPool ? undefined : IDLE_SORTABLE_TRANSITION;
		// a tier row follows the pointer itself, without easing
		if (current.isTierDrag && current.id === id && !current.isKeyboard) {
			return undefined;
		}
		// a tier's items render again with every move, which keeps the ones staying put on dnd-kit's resting transition
		const isPlacedItem =
			!options?.isInPool &&
			current.id !== id &&
			DragIds.tierIdFromSortableId(id) === null;
		const transform = transformOf(id);
		if (
			isPlacedItem &&
			(!transform || (transform.x === 0 && transform.y === 0))
		) {
			return IDLE_SORTABLE_TRANSITION;
		}

		return SORT_TRANSITION;
	};

	const overlay = createMemo(() => {
		const current = active();
		if (!current || current.isTierDrag) return null;

		return {
			id: current.id,
			rect: current.initialRect,
			delta: delta(),
			isKeyboard: current.isKeyboard,
		};
	});

	const dnd: TierListDnd = {
		describedById: accessibility.describedById,
		activeId,
		overId,
		overlay,
		registerSortable: (id, element, { isDroppable }) => {
			sortables.set(id, element);
			if (isDroppable) droppableSortableIds.add(id);
			else droppableSortableIds.delete(id);

			return () => {
				if (sortables.get(id) !== element) return;
				sortables.delete(id);
				droppableSortableIds.delete(id);
			};
		},
		registerDroppable: (id, element) => {
			droppables.set(id, element);

			return () => {
				if (droppables.get(id) === element) droppables.delete(id);
			};
		},
		registerTierList: (element) => {
			tierListElement = element;

			return () => {
				if (tierListElement === element) tierListElement = null;
			};
		},
		startPointerDrag,
		handleKeyDown,
		transformOf,
		transitionOf,
	};

	return (
		<TierListDndContext value={dnd}>
			{props.children}
			<Show when={overlay()}>
				{(shown) => (
					<div
						style={{
							position: "fixed",
							"touch-action": "none",
							width: `${shown().rect.width}px`,
							height: `${shown().rect.height}px`,
							top: `${shown().rect.top}px`,
							left: `${shown().rect.left}px`,
							transform: `translate3d(${shown().delta.x}px, ${shown().delta.y}px, 0) scaleX(1) scaleY(1)`,
							transition: shown().isKeyboard
								? KEYBOARD_OVERLAY_TRANSITION
								: undefined,
							"z-index": "999",
						}}
					>
						{props.renderOverlay(shown().id)}
					</div>
				)}
			</Show>
			<accessibility.Markup />
		</TierListDndContext>
	);
}

function touchActivation(touchAction: string) {
	if (touchAction === "pan-x") {
		return {
			delay: TOUCH_HOLD_MS,
			distance: { y: TOUCH_MOVE_PX },
			tolerance: { x: TOUCH_MOVE_PX },
		};
	}
	if (touchAction === "pan-y") {
		return {
			delay: TOUCH_HOLD_MS,
			distance: { x: TOUCH_MOVE_PX },
			tolerance: { y: TOUCH_MOVE_PX },
		};
	}

	return undefined;
}

/** The element's rect without the transform it is displaced by while sorting. */
function layoutRect(element: HTMLElement): Rect {
	const rect = element.getBoundingClientRect();
	const transform = getComputedStyle(element).transform;
	const matrix =
		transform && transform !== "none" ? new DOMMatrix(transform) : null;
	const left = rect.left - (matrix?.e ?? 0);
	const top = rect.top - (matrix?.f ?? 0);

	return {
		left,
		top,
		width: rect.width,
		height: rect.height,
		right: left + rect.width,
		bottom: top + rect.height,
	};
}

function translate(rect: Rect, by: Point): Rect {
	return {
		...rect,
		left: rect.left + by.x,
		right: rect.right + by.x,
		top: rect.top + by.y,
		bottom: rect.bottom + by.y,
	};
}

function rectCenter(rect: Rect): Point {
	return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function closestCenter(
	rect: Rect,
	candidates: Array<{ id: string; rect: Rect }>,
) {
	const center = rectCenter(rect);

	return (
		R.firstBy(candidates, (candidate) => {
			const candidateCenter = rectCenter(candidate.rect);
			return Math.hypot(
				candidateCenter.x - center.x,
				candidateCenter.y - center.y,
			);
		})?.id ?? null
	);
}

function cornersDistance(point: Point, rect: Rect) {
	const corners = [
		{ x: rect.left, y: rect.top },
		{ x: rect.right, y: rect.top },
		{ x: rect.left, y: rect.bottom },
		{ x: rect.right, y: rect.bottom },
	];

	return R.sumBy(corners, (corner) =>
		Math.hypot(corner.x - point.x, corner.y - point.y),
	);
}

function isPointWithin(point: Point, rect: Omit<Rect, "width" | "height">) {
	return (
		point.x >= rect.left &&
		point.x <= rect.right &&
		point.y >= rect.top &&
		point.y <= rect.bottom
	);
}

/** Slid out of the way the pool takes no pointer until the drop, even where the page scrolled it back into view. */
function takesPointer(element: HTMLElement) {
	return getComputedStyle(element).pointerEvents !== "none";
}

/** In the lower half of the screen, below the end of the tiers (and their add button). */
function isPastEndOf(tierList: HTMLElement | null, dragged: Rect | null) {
	if (!tierList || !dragged) return false;

	const draggedCenterY = rectCenter(dragged).y;

	return (
		draggedCenterY > tierList.getBoundingClientRect().bottom &&
		draggedCenterY > window.innerHeight / 2
	);
}

function isRectCenterWithin(rect: Rect, container: Rect) {
	return isPointWithin(rectCenter(rect), container);
}

function itemsOnLineNearestTo(
	y: number,
	items: Array<{ id: string; rect: Rect }>,
) {
	const verticalDistance = (item: { rect: Rect }) =>
		Math.max(item.rect.top - y, y - item.rect.bottom, 0);
	const nearestRect = R.firstBy(items, verticalDistance)!.rect;
	const nearestLineCenterY = nearestRect.top + nearestRect.height / 2;

	return items.filter(
		(item) =>
			item.rect.top <= nearestLineCenterY &&
			nearestLineCenterY <= item.rect.bottom,
	);
}

function verticalGap(
	rects: Array<Rect | undefined>,
	index: number,
	activeIndex: number,
) {
	const currentRect = rects[index];
	const previousRect = rects[index - 1];
	const nextRect = rects[index + 1];
	if (!currentRect) return 0;

	if (activeIndex < index) {
		return previousRect
			? currentRect.top - previousRect.bottom
			: nextRect
				? nextRect.top - currentRect.bottom
				: 0;
	}

	return nextRect
		? nextRect.top - currentRect.bottom
		: previousRect
			? currentRect.top - previousRect.bottom
			: 0;
}

function isSameTransforms(a: Map<string, Point>, b: Map<string, Point>) {
	if (a.size !== b.size) return false;

	for (const [id, point] of a) {
		const other = b.get(id);
		if (!other || other.x !== point.x || other.y !== point.y) return false;
	}

	return true;
}
