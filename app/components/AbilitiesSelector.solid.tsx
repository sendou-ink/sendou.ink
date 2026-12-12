// twin-of: AbilitiesSelector.tsx@f0c62f1337cc
import { createMemo, createSignal, onSettled, Show } from "solid-js";
import type {
	Ability as AbilityName,
	AbilityWithUnknown,
	BuildAbilitiesTupleWithUnknown,
} from "~/modules/in-game-lists/types";
import { abilityImageUrl } from "~/utils/urls";
import styles from "./AbilitiesSelector.module.css";
import { Ability } from "./Ability";
import { AbilityPalette, AbilityPaletteButton } from "./AbilityPalette";
import * as AbilitySlots from "./AbilitySlots";
import { createDndAccessibility } from "./DragAndDrop";
import { Image } from "./Image";

const SLOTS_DROPPABLE_ID = "slots";
const PREVIEW_SHOW_DELAY_MS = 150;
const PREVIEW_HIDE_DELAY_MS = 100;
const MOUSE_ACTIVATION_DISTANCE_PX = 4;
const TOUCH_ACTIVATION_DELAY_MS = 200;
const TOUCH_ACTIVATION_TOLERANCE_PX = 5;

const SLOTS: AbilitySlots.Slot[] = [0, 1, 2].flatMap((rowI) =>
	[0, 1, 2, 3].map((abilityI) => ({ rowI, abilityI })),
);

interface DragData {
	ability: AbilityName;
	from?: AbilitySlots.Slot;
}

interface ActiveDrag extends DragData {
	/** The dragged element's rect at drag start, the overlay's origin. */
	rect: Rect;
}

type DropTarget = AbilitySlots.Slot | typeof SLOTS_DROPPABLE_ID | null;

interface AbilitiesSelectorProps {
	selectedAbilities: BuildAbilitiesTupleWithUnknown;
	onChange: (newAbilities: BuildAbilitiesTupleWithUnknown) => void;
}

export function AbilitiesSelector(props: AbilitiesSelectorProps) {
	const [dragging, setDragging] = createSignal<ActiveDrag | null>(null);
	// the hidden instructions and live region dnd-kit's `DndContext` renders in the React build
	const dndAccessibility = createDndAccessibility();
	const [pointerDelta, setPointerDelta] = createSignal<Point>({ x: 0, y: 0 });
	const [dropTarget, setDropTarget] = createSignal<DropTarget>(null);
	const [previewAbility, setPreviewAbility] = createSignal<AbilityName | null>(
		null,
	);
	let previewTimeout: ReturnType<typeof setTimeout> | undefined;
	let suppressClick = false;
	let stopPointerTracking: (() => void) | undefined;
	let slotsElement!: HTMLDivElement;
	const slotElements = new Map<AbilitySlots.Slot, HTMLDivElement>();

	onSettled(() => () => {
		stopPointerTracking?.();
		clearTimeout(previewTimeout);
	});

	const previewSlot = createMemo(() => {
		const ability = previewAbility();

		return !dragging() && ability
			? AbilitySlots.firstEmptyValidSlot(props.selectedAbilities, ability)
			: null;
	});

	const canDropAt = (data: DragData, slot: AbilitySlots.Slot) =>
		data.from
			? AbilitySlots.canMove(props.selectedAbilities, data.from, slot)
			: AbilitySlots.canPlaceAt(data.ability, slot);

	const isAllowedAt = (slot: AbilitySlots.Slot) => {
		const drag = dragging();
		if (drag) return canDropAt(drag, slot);

		const ability = previewAbility();
		return !ability || !previewSlot() || AbilitySlots.canPlaceAt(ability, slot);
	};

	const isDragSourceAt = (slot: AbilitySlots.Slot) => {
		const from = dragging()?.from;

		return from ? isSameSlot(from, slot) : false;
	};

	const ghostAbilityAt = (slot: AbilitySlots.Slot) => {
		const ability = previewAbility();
		const slotToPreview = previewSlot();

		return ability && slotToPreview && isSameSlot(slotToPreview, slot)
			? ability
			: null;
	};

	const dropRemoves = () => Boolean(dragging()?.from) && dropTarget() === null;

	// switching between abilities is instant, only showing and hiding the preview is delayed
	const schedulePreview = (
		ability: AbilityName | null,
		{ immediate = false } = {},
	) => {
		if (previewTimeout) clearTimeout(previewTimeout);

		if (immediate || (ability && previewAbility())) {
			setPreviewAbility(ability);
			return;
		}

		previewTimeout = setTimeout(
			() => setPreviewAbility(ability),
			ability ? PREVIEW_SHOW_DELAY_MS : PREVIEW_HIDE_DELAY_MS,
		);
	};

	const handleSlotClick = (slot: AbilitySlots.Slot) => {
		if (suppressClick) return;

		props.onChange(AbilitySlots.remove(props.selectedAbilities, slot));
	};

	const handlePaletteClick = (ability: AbilityName) => {
		if (suppressClick) return;

		props.onChange(AbilitySlots.add(props.selectedAbilities, ability));
	};

	// "pointer within" collision: a slot wins over the slots container around it
	const dropTargetAt = (data: DragData, point: Point): DropTarget => {
		const slot = SLOTS.find(
			(candidate) =>
				canDropAt(data, candidate) &&
				isPointWithin(point, slotElements.get(candidate)),
		);
		if (slot) return slot;

		return isPointWithin(point, slotsElement) ? SLOTS_DROPPABLE_ID : null;
	};

	const startDrag = (event: PointerEvent, data: DragData) => {
		const element = event.currentTarget as HTMLElement;

		stopPointerTracking = trackPointerDrag(event, {
			onStart: (delta, point) => {
				setDragging({ ...data, rect: untransformedRect(element) });
				setPointerDelta(delta);
				setDropTarget(dropTargetAt(data, point));
				schedulePreview(null, { immediate: true });
			},
			onMove: (delta, point) => {
				setPointerDelta(delta);
				setDropTarget(dropTargetAt(data, point));
			},
			onEnd: () => handleDragEnd(data),
			onCancel: stopDragging,
		});
	};

	const handleDragEnd = (data: DragData) => {
		const target = dropTarget();

		stopDragging();

		if (target && target !== SLOTS_DROPPABLE_ID) {
			props.onChange(
				data.from
					? AbilitySlots.move(props.selectedAbilities, data.from, target)
					: AbilitySlots.placeAt(props.selectedAbilities, data.ability, target),
			);
		} else if (data.from && !target) {
			props.onChange(AbilitySlots.remove(props.selectedAbilities, data.from));
		}
	};

	// the pointer release that ends a drag also fires a click on the dragged element
	const stopDragging = () => {
		setDragging(null);
		setDropTarget(null);
		suppressClick = true;
		setTimeout(() => {
			suppressClick = false;
		});
	};

	const preventScrollWhileDragging = (event: TouchEvent) => {
		if (dragging()) event.preventDefault();
	};

	return (
		<>
			<div
				ref={(element) =>
					element.addEventListener("touchmove", preventScrollWhileDragging, {
						passive: false,
					})
				}
				class={styles.container}
				data-testid="ability-selector"
			>
				<div ref={slotsElement} class={styles.slots}>
					{SLOTS.map((slot) => (
						<AbilitySlot
							ref={(element) => slotElements.set(slot, element)}
							slot={slot}
							ability={props.selectedAbilities[slot.rowI][slot.abilityI]}
							isDragSource={isDragSourceAt(slot)}
							isAllowed={isAllowedAt(slot)}
							isHighlighted={dropTarget() === slot}
							ghostAbility={ghostAbilityAt(slot)}
							onClick={() => handleSlotClick(slot)}
							onPointerDown={(event) => {
								const ability =
									props.selectedAbilities[slot.rowI][slot.abilityI];
								if (ability !== "UNKNOWN") {
									startDrag(event, { ability, from: slot });
								}
							}}
						/>
					))}
				</div>
				<AbilityPalette
					renderAbility={(ability) => (
						<PaletteButton
							ability={ability}
							isUnplaceable={
								!AbilitySlots.firstEmptyValidSlot(
									props.selectedAbilities,
									ability,
								)
							}
							isDragging={!dragging()?.from && dragging()?.ability === ability}
							onClick={() => handlePaletteClick(ability)}
							onPreviewChange={(isPreviewing) =>
								schedulePreview(isPreviewing ? ability : null)
							}
							onPointerDown={(event) => startDrag(event, { ability })}
						/>
					)}
				/>
			</div>
			<Show when={dragging()}>
				{(drag) => (
					<div
						style={{
							position: "fixed",
							"touch-action": "none",
							width: `${drag().rect.width}px`,
							height: `${drag().rect.height}px`,
							top: `${drag().rect.top}px`,
							left: `${drag().rect.left}px`,
							transform: `translate3d(${pointerDelta().x}px, ${pointerDelta().y}px, 0) scaleX(1) scaleY(1)`,
							"z-index": "999",
						}}
					>
						<div
							class={[
								styles.dragOverlay,
								{ [styles.dropRemoves]: dropRemoves() },
							]}
						>
							<Ability ability={drag().ability} size="SUB" />
						</div>
					</div>
				)}
			</Show>
			<dndAccessibility.Markup />
		</>
	);
}

function AbilitySlot(props: {
	ref: (element: HTMLDivElement) => void;
	slot: AbilitySlots.Slot;
	ability: AbilityWithUnknown;
	isDragSource: boolean;
	isAllowed: boolean;
	isHighlighted: boolean;
	ghostAbility: AbilityName | null;
	onClick: () => void;
	onPointerDown: (event: PointerEvent) => void;
}) {
	return (
		<div
			ref={props.ref}
			class={[
				styles.slot,
				{
					[styles.draggable]: props.ability !== "UNKNOWN",
					[styles.dimmed]: !props.isAllowed,
					[styles.dragSource]: props.isDragSource,
					[styles.highlighted]: props.isHighlighted,
				},
			]}
			onPointerDown={(event) => props.onPointerDown(event)}
		>
			<Ability
				ability={props.ability}
				size={props.slot.abilityI === 0 ? "MAIN" : "SUB"}
				onClick={props.onClick}
			/>
			<Show when={props.ghostAbility}>
				{(ghostAbility) => (
					<Image
						alt=""
						path={abilityImageUrl(ghostAbility())}
						containerClassName={styles.ghost}
					/>
				)}
			</Show>
		</div>
	);
}

function PaletteButton(props: {
	ability: AbilityName;
	isUnplaceable: boolean;
	isDragging: boolean;
	onClick: () => void;
	onPreviewChange: (isPreviewing: boolean) => void;
	onPointerDown: (event: PointerEvent) => void;
}) {
	return (
		<AbilityPaletteButton
			ability={props.ability}
			class={props.isDragging ? styles.isDragging : undefined}
			aria-disabled={props.isUnplaceable ? "true" : undefined}
			onClick={() => props.onClick()}
			onPointerEnter={(event) => {
				if (event.pointerType === "mouse") props.onPreviewChange(true);
			}}
			onPointerLeave={() => props.onPreviewChange(false)}
			onFocus={(event) => {
				if (event.currentTarget.matches(":focus-visible")) {
					props.onPreviewChange(true);
				}
			}}
			onBlur={() => props.onPreviewChange(false)}
			onPointerDown={(event) => props.onPointerDown(event)}
		/>
	);
}

interface Point {
	x: number;
	y: number;
}

interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

interface PointerDragHandlers {
	onStart: (delta: Point, point: Point) => void;
	onMove: (delta: Point, point: Point) => void;
	onEnd: () => void;
	onCancel: () => void;
}

/** Starts a drag once a mouse/pen moved or a touch was held still and reports it; returns a silent stop. */
function trackPointerDrag(
	downEvent: PointerEvent,
	handlers: PointerDragHandlers,
) {
	if (!downEvent.isPrimary || downEvent.button !== 0) return;

	const origin = pointOf(downEvent);
	const isTouch = downEvent.pointerType === "touch";
	const listeners = new AbortController();
	const options = { signal: listeners.signal };
	let isActive = false;
	let point = origin;

	const delta = () => ({ x: point.x - origin.x, y: point.y - origin.y });
	const activate = () => {
		isActive = true;
		handlers.onStart(delta(), point);
	};
	const activationTimeout = isTouch
		? setTimeout(activate, TOUCH_ACTIVATION_DELAY_MS)
		: undefined;
	const stop = () => {
		clearTimeout(activationTimeout);
		listeners.abort();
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
				handlers.onMove(delta(), point);
				return;
			}

			const distance = Math.hypot(point.x - origin.x, point.y - origin.y);
			if (isTouch) {
				if (distance > TOUCH_ACTIVATION_TOLERANCE_PX) stop();
			} else if (distance > MOUSE_ACTIVATION_DISTANCE_PX) {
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
	window.addEventListener(
		"keydown",
		(event) => {
			if (event.key === "Escape") cancel();
		},
		options,
	);
	window.addEventListener(
		"contextmenu",
		(event) => event.preventDefault(),
		options,
	);
	window.addEventListener(
		"selectstart",
		(event) => event.preventDefault(),
		options,
	);

	return stop;
}

function pointOf(event: PointerEvent): Point {
	return { x: event.clientX, y: event.clientY };
}

// ignores the hover/highlight scale (centered transform origin)
function untransformedRect(element: HTMLElement): Rect {
	const rect = element.getBoundingClientRect();
	const width = element.offsetWidth;
	const height = element.offsetHeight;

	return {
		left: rect.left + (rect.width - width) / 2,
		top: rect.top + (rect.height - height) / 2,
		width,
		height,
	};
}

function isPointWithin(point: Point, element: HTMLElement | undefined) {
	if (!element) return false;

	const rect = untransformedRect(element);
	return (
		rect.left <= point.x &&
		point.x <= rect.left + rect.width &&
		rect.top <= point.y &&
		point.y <= rect.top + rect.height
	);
}

function isSameSlot(a: AbilitySlots.Slot, b: AbilitySlots.Slot) {
	return a.rowI === b.rowI && a.abilityI === b.abilityI;
}
