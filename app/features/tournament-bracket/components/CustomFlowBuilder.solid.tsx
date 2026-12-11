// twin-of: CustomFlowBuilder.tsx@2bd158de1327
import type { JSX } from "@solidjs/web";
import { nanoid } from "nanoid";
import {
	type Accessor,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	For,
	onSettled,
	Show,
	untrack,
	useContext,
} from "solid-js";
import {
	announcements,
	createDndAccessibility,
	type Point,
	trackPointerDrag,
	transformToString,
} from "~/components/DragAndDrop";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { GripVertical, Plus, X } from "~/components/icons/lucide";
import type { CustomPickBanFlow, CustomPickBanStep } from "~/db/tables-json";
import {
	ACTION_TYPES,
	type ActionType,
	WHO_SIDES,
	type WhoSide,
} from "~/features/tournament-bracket/tournament-bracket-constants";
import { useLayoutSize } from "~/hooks/useLayoutSize";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	type CustomFlowValidationError,
	validateCustomFlowSection,
} from "../core/PickBan";
import styles from "./CustomFlowBuilder.module.css";

const WHO_I18N_KEYS = {
	RANDOM: "tournament:customFlow.who.RANDOM",
	RANDOM_OTHER: "tournament:customFlow.who.RANDOM_OTHER",
	ALPHA: "tournament:customFlow.who.ALPHA",
	BRAVO: "tournament:customFlow.who.BRAVO",
	HIGHER_SEED: "tournament:customFlow.who.HIGHER_SEED",
	LOWER_SEED: "tournament:customFlow.who.LOWER_SEED",
	WINNER: "tournament:customFlow.who.WINNER",
	LOSER: "tournament:customFlow.who.LOSER",
} as const;

const ACTION_I18N_KEYS = {
	ROLL: "tournament:customFlow.action.ROLL",
	PICK: "tournament:customFlow.action.PICK",
	PICK_NO_MODE_REPEAT: "tournament:customFlow.action.PICK_NO_MODE_REPEAT",
	BAN: "tournament:customFlow.action.BAN",
	MODE_PICK: "tournament:customFlow.action.MODE_PICK",
	MODE_BAN: "tournament:customFlow.action.MODE_BAN",
} as const;

const BEFORE_SET_INVALID_WHO: ReadonlySet<WhoSide> = new Set([
	"WINNER",
	"LOSER",
]);

/** dnd-kit's `PointerSensor` activation distance the React build used. */
const POINTER_ACTIVATION_DISTANCE_PX = 8;
/** What dnd-kit's `useSortable` transitions the rows of the list being sorted with. */
const SORTING_TRANSITION = "transform 250ms ease";
const OVERLAY_Z_INDEX = "999";

function validationErrorToI18nKey(error: CustomFlowValidationError) {
	switch (error) {
		case "STEP_MISSING_ACTION":
			return "tournament:customFlow.validation.stepMissingAction" as const;
		case "STEP_MISSING_WHO":
			return "tournament:customFlow.validation.stepMissingWho" as const;
		case "LAST_STEP_MUST_BE_PICK_OR_ROLL":
			return "tournament:customFlow.validation.lastStepMustBePickOrRoll" as const;
		case "WINNER_LOSER_IN_PRE_SET":
			return "tournament:customFlow.validation.winnerLoserInPreSet" as const;
		case "TOO_MANY_MODE_PICKS":
			return "tournament:customFlow.validation.tooManyModePicks" as const;
		case "TOO_MANY_MAP_PICKS":
			return "tournament:customFlow.validation.tooManyMapPicks" as const;
		case "SAME_TEAM_MODE_AND_MAP_PICK":
			return "tournament:customFlow.validation.sameTeamModeAndMapPick" as const;
	}
}

interface PartialStep {
	id: string;
	action?: ActionType;
	side?: WhoSide;
}

type Section = "preSet" | "postGame";

export function CustomFlowBuilder(props: {
	value: CustomPickBanFlow | null;
	onChange: (flow: CustomPickBanFlow | null) => void;
}) {
	const { t } = useTranslation(["tournament"]);
	// a one-time snapshot like React's state initializers: the value is what the steps report up, it must not reset them
	const initialSteps = untrack(() => ({
		preSet: props.value?.preSet.length
			? props.value.preSet.map((s) => ({ id: nanoid(), ...s }))
			: [{ id: nanoid() }],
		postGame: props.value?.postGame.length
			? props.value.postGame.map((s) => ({ id: nanoid(), ...s }))
			: [{ id: nanoid() }],
	}));
	const [preSetSteps, setPreSetSteps] = createSignal<PartialStep[]>(
		initialSteps.preSet,
	);
	const [postGameSteps, setPostGameSteps] = createSignal<PartialStep[]>(
		initialSteps.postGame,
	);
	const [activeDragId, setActiveDragId] = createSignal<string | null>(null);
	const [dragOverInfo, setDragOverInfo] = createSignal<{
		overId: string;
		valid: boolean;
	} | null>(null);

	const syncFlow = (newPreSet: PartialStep[], newPostGame: PartialStep[]) => {
		const preSetComplete = stepsToFlow(newPreSet);
		const postGameComplete = stepsToFlow(newPostGame);

		if (preSetComplete && postGameComplete) {
			props.onChange({ preSet: preSetComplete, postGame: postGameComplete });
		} else {
			props.onChange(null);
		}
	};

	const updatePreSetSteps = (newSteps: PartialStep[]) => {
		setPreSetSteps(newSteps);
		syncFlow(newSteps, postGameSteps());
	};

	const updatePostGameSteps = (newSteps: PartialStep[]) => {
		setPostGameSteps(newSteps);
		syncFlow(preSetSteps(), newSteps);
	};

	const handlePaletteDrop = (activeId: string, overId: string) => {
		const chipType = activeId.replace("palette-", "");
		const isWhoChip = WHO_SIDES.includes(chipType as WhoSide);
		const isActionChip = ACTION_TYPES.includes(chipType as ActionType);

		const dropParts = overId.split("-");
		const section = dropParts[0];
		const stepIdx = Number(dropParts[1]);
		const slotType = dropParts[2]; // "who" or "action"

		if (slotType === "who" && !isWhoChip) return;
		if (slotType === "action" && !isActionChip) return;

		// validate Winner/Loser in Before set
		if (
			section === "preSet" &&
			slotType === "who" &&
			isWhoChip &&
			BEFORE_SET_INVALID_WHO.has(chipType as WhoSide)
		) {
			return;
		}

		const steps = section === "preSet" ? preSetSteps() : postGameSteps();
		const setSteps =
			section === "preSet" ? updatePreSetSteps : updatePostGameSteps;

		const newSteps = [...steps];
		const step = { ...newSteps[stepIdx] };

		if (slotType === "who") {
			step.side = chipType as WhoSide;
		} else {
			step.action = chipType as ActionType;
			if (chipType === "ROLL") {
				step.side = undefined;
			}
		}

		newSteps[stepIdx] = step;
		setSteps(newSteps);
	};

	const handleRowReorder = (activeId: string, overId: string) => {
		if (!activeId.startsWith("row-") || !overId.startsWith("row-")) return;

		const activeParts = activeId.split("-");
		const overParts = overId.split("-");
		const activeSection = activeParts[1];
		const overSection = overParts[1];

		if (activeSection !== overSection) return;

		const activeIdx = Number(activeParts[2]);
		const overIdx = Number(overParts[2]);

		if (activeIdx === overIdx) return;

		const steps = activeSection === "preSet" ? preSetSteps() : postGameSteps();
		const setSteps =
			activeSection === "preSet" ? updatePreSetSteps : updatePostGameSteps;

		setSteps(arrayMove(steps, activeIdx, overIdx));
	};

	const dnd = createFlowDnd({
		onDragStart: (activeId) => setActiveDragId(activeId),
		onDragOver: (activeId, overId) => {
			if (!overId) {
				setDragOverInfo(null);
				return;
			}

			setDragOverInfo({ overId, valid: isDropValid(activeId, overId) });
		},
		onDragEnd: (activeId, overId) => {
			setActiveDragId(null);
			setDragOverInfo(null);

			if (!overId) return;

			// palette chip drop onto a slot
			if (activeId.startsWith("palette-")) {
				handlePaletteDrop(activeId, overId);
				return;
			}

			// row reordering within a section
			handleRowReorder(activeId, overId);
		},
		onDragCancel: () => {
			setActiveDragId(null);
			setDragOverInfo(null);
		},
		sortableIdsOf: (section) =>
			(section === "preSet" ? preSetSteps() : postGameSteps()).map(
				(_, i) => `row-${section}-${i}`,
			),
	});

	const layoutSize = useLayoutSize();
	const isMobile = () => layoutSize() === "mobile";

	const preSetErrors = () =>
		validateCustomFlowSection(preSetSteps(), "preSet").map((e) =>
			t(validationErrorToI18nKey(e)),
		);
	const postGameErrors = () =>
		validateCustomFlowSection(postGameSteps(), "postGame").map((e) =>
			t(validationErrorToI18nKey(e)),
		);

	return (
		<FlowDndContext value={dnd}>
			<div class={styles.container}>
				<ChipPalette />

				{isMobile() ? (
					<SendouTabs>
						<SendouTabList>
							<SendouTab id="preSet">
								{t("tournament:customFlow.beforeSet")}
							</SendouTab>
							<SendouTab id="postGame">
								{t("tournament:customFlow.afterMap")}
							</SendouTab>
						</SendouTabList>
						<SendouTabPanel id="preSet">
							<StepListSection
								section="preSet"
								steps={preSetSteps()}
								onStepsChange={updatePreSetSteps}
								errors={preSetErrors()}
								dragOverInfo={dragOverInfo()}
							/>
						</SendouTabPanel>
						<SendouTabPanel id="postGame">
							<StepListSection
								section="postGame"
								steps={postGameSteps()}
								onStepsChange={updatePostGameSteps}
								errors={postGameErrors()}
								dragOverInfo={dragOverInfo()}
							/>
						</SendouTabPanel>
					</SendouTabs>
				) : (
					<div class={styles.sections}>
						<StepListSection
							title={t("tournament:customFlow.beforeSet")}
							section="preSet"
							steps={preSetSteps()}
							onStepsChange={updatePreSetSteps}
							errors={preSetErrors()}
							dragOverInfo={dragOverInfo()}
						/>
						<StepListSection
							title={t("tournament:customFlow.afterMap")}
							section="postGame"
							steps={postGameSteps()}
							onStepsChange={updatePostGameSteps}
							errors={postGameErrors()}
							dragOverInfo={dragOverInfo()}
						/>
					</div>
				)}
			</div>

			<Show when={dnd.overlay()}>
				{(overlay) => (
					<div
						class={styles.overlay}
						style={{
							position: "fixed",
							width: `${overlay().rect.width}px`,
							height: `${overlay().rect.height}px`,
							top: `${overlay().rect.top}px`,
							left: `${overlay().rect.left}px`,
							transform: transformToString(overlay().delta),
							"touch-action": "none",
							"z-index": OVERLAY_Z_INDEX,
						}}
					>
						{activeDragId() ? (
							<DragOverlayChip dragId={activeDragId()!} />
						) : null}
					</div>
				)}
			</Show>
			<dnd.Markup />
		</FlowDndContext>
	);
}

function ChipPalette() {
	const { t } = useTranslation(["tournament"]);

	return (
		<div class={styles.palette}>
			<div class={styles.paletteGroup}>
				<span class={styles.paletteLabel}>
					{t("tournament:customFlow.who")}
				</span>
				{WHO_SIDES.map((who) => (
					<PaletteChip
						id={`palette-${who}`}
						type="who"
						label={t(WHO_I18N_KEYS[who])}
					/>
				))}
			</div>
			<div class={styles.paletteGroup}>
				<span class={styles.paletteLabel}>
					{t("tournament:customFlow.action")}
				</span>
				{ACTION_TYPES.map((action) => (
					<PaletteChip
						id={`palette-${action}`}
						type="action"
						label={t(ACTION_I18N_KEYS[action])}
					/>
				))}
			</div>
		</div>
	);
}

function PaletteChip(props: {
	id: string;
	type: "who" | "action";
	label: string;
}) {
	const dnd = useContext(FlowDndContext);
	let element!: HTMLDivElement;
	const isDragging = () => dnd.activeId() === props.id;

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: role comes from the draggable attributes
		<div
			ref={element}
			class={[
				styles.chip,
				{
					[styles.chipWho]: props.type === "who",
					[styles.chipAction]: props.type === "action",
					[styles.chipDragging]: isDragging(),
				},
			]}
			onPointerDown={(event) => dnd.startPointerDrag(event, props.id, element)}
			onKeyDown={(event) => dnd.handleKeyDown(event, props.id, element)}
			{...draggableAttributes(dnd.describedById, isDragging, "draggable")}
		>
			{props.label}
		</div>
	);
}

function StepListSection(props: {
	title?: string;
	section: Section;
	steps: PartialStep[];
	onStepsChange: (steps: PartialStep[]) => void;
	errors: string[];
	dragOverInfo: { overId: string; valid: boolean } | null;
}) {
	const { t } = useTranslation(["tournament"]);

	const addStep = () => {
		props.onStepsChange([...props.steps, { id: nanoid() }]);
	};

	const removeStep = (idx: number) => {
		if (props.steps.length <= 1) return;
		props.onStepsChange(props.steps.filter((_, i) => i !== idx));
	};

	return (
		<div class={styles.section}>
			{props.title ? (
				<div class={styles.sectionHeader}>{props.title}</div>
			) : null}
			<div class={styles.stepList}>
				<For each={props.steps} keyed={(step) => step.id}>
					{(step, i) => (
						<StepRow
							step={step()}
							index={i()}
							section={props.section}
							canRemove={props.steps.length > 1}
							onRemove={() => removeStep(i())}
							dragOverInfo={props.dragOverInfo}
						/>
					)}
				</For>
			</div>
			<SendouButton
				class={styles.addStepButton}
				size="small"
				variant="outlined"
				icon={<Plus />}
				onClick={addStep}
			>
				{t("tournament:customFlow.addStep")}
			</SendouButton>
			<For each={props.errors}>
				{(error) => <div class={styles.validationError}>{error}</div>}
			</For>
		</div>
	);
}

function StepRow(props: {
	step: PartialStep;
	index: number;
	section: Section;
	canRemove: boolean;
	onRemove: () => void;
	dragOverInfo: { overId: string; valid: boolean } | null;
}) {
	const { t } = useTranslation(["tournament"]);
	const dnd = useContext(FlowDndContext);
	const sortableId = () => `row-${props.section}-${props.index}`;
	let element!: HTMLDivElement;
	const isDragging = () => dnd.activeId() === sortableId();

	useDroppable(sortableId, () => element);

	const isRoll = () => props.step.action === "ROLL";
	const whoDropId = () => `${props.section}-${props.index}-who`;
	const actionDropId = () => `${props.section}-${props.index}-action`;

	return (
		<div
			ref={element}
			style={{
				transform: transformToString(dnd.transformOf(sortableId())),
				transition: dnd.transitionOf(props.section),
			}}
			class={[styles.stepRow, { [styles.stepRowDragging]: isDragging() }]}
		>
			<button
				type="button"
				class={styles.dragHandle}
				onPointerDown={(event) =>
					dnd.startPointerDrag(event, sortableId(), element)
				}
				onKeyDown={(event) => dnd.handleKeyDown(event, sortableId(), element)}
				{...draggableAttributes(dnd.describedById, isDragging, "sortable")}
			>
				<GripVertical size={16} />
			</button>
			{isRoll() ? null : (
				<DropZone
					id={whoDropId()}
					type="who"
					filled={props.step.side}
					label={
						props.step.side ? t(WHO_I18N_KEYS[props.step.side]) : undefined
					}
					dragOverInfo={props.dragOverInfo}
				/>
			)}
			<DropZone
				id={actionDropId()}
				type="action"
				filled={props.step.action}
				label={
					props.step.action ? t(ACTION_I18N_KEYS[props.step.action]) : undefined
				}
				dragOverInfo={props.dragOverInfo}
			/>
			<button
				type="button"
				class={[
					styles.removeButton,
					{ [styles.removeButtonHidden]: !props.canRemove },
				]}
				onClick={() => props.onRemove()}
				aria-label="Remove step"
			>
				<X size={14} />
			</button>
		</div>
	);
}

function DropZone(props: {
	id: string;
	type: "who" | "action";
	filled?: string;
	label?: string;
	dragOverInfo: { overId: string; valid: boolean } | null;
}) {
	const { t } = useTranslation(["tournament"]);
	const dnd = useContext(FlowDndContext);
	let element!: HTMLDivElement;

	useDroppable(
		() => props.id,
		() => element,
	);

	const isOver = () => dnd.overId() === props.id;
	const isValid = () =>
		props.dragOverInfo?.overId === props.id ? props.dragOverInfo.valid : true;

	return (
		<div
			ref={element}
			class={[
				styles.dropZone,
				{
					[styles.dropZoneWho]: props.type === "who",
					[styles.dropZoneAction]: props.type === "action",
					[styles.dropZoneOver]: isOver() && isValid(),
					[styles.dropZoneInvalid]: isOver() && !isValid(),
					[styles.dropZoneFilled]: Boolean(props.filled),
				},
			]}
		>
			{props.label ??
				(props.type === "who"
					? t("tournament:customFlow.whoPlaceholder")
					: t("tournament:customFlow.actionPlaceholder"))}
		</div>
	);
}

function DragOverlayChip(props: { dragId: string }) {
	const { t } = useTranslation(["tournament"]);

	const chipType = () => props.dragId.replace("palette-", "");
	const isWho = () => WHO_SIDES.includes(chipType() as WhoSide);

	return (
		<>
			{props.dragId.startsWith("palette-") ? (
				<div
					class={[
						styles.chip,
						{
							[styles.chipWho]: isWho(),
							[styles.chipAction]: !isWho(),
						},
					]}
				>
					{isWho()
						? t(WHO_I18N_KEYS[chipType() as WhoSide])
						: t(ACTION_I18N_KEYS[chipType() as ActionType])}
				</div>
			) : null}
		</>
	);
}

function isDropValid(activeId: string, overId: string): boolean {
	if (!activeId.startsWith("palette-")) return true;

	const chipType = activeId.replace("palette-", "");
	const isWhoChip = WHO_SIDES.includes(chipType as WhoSide);
	const isActionChip = ACTION_TYPES.includes(chipType as ActionType);

	const dropParts = overId.split("-");
	const section = dropParts[0];
	const slotType = dropParts[2];

	if (slotType === "who" && !isWhoChip) return false;
	if (slotType === "action" && !isActionChip) return false;

	if (
		section === "preSet" &&
		slotType === "who" &&
		isWhoChip &&
		BEFORE_SET_INVALID_WHO.has(chipType as WhoSide)
	) {
		return false;
	}

	return true;
}

function stepsToFlow(steps: PartialStep[]): CustomPickBanStep[] | null {
	const result: CustomPickBanStep[] = [];
	for (const step of steps) {
		if (!step.action) return null;
		if (step.action !== "ROLL" && !step.side) return null;
		result.push({
			action: step.action,
			side: step.action === "ROLL" ? undefined : step.side,
		});
	}
	return result;
}

function arrayMove<T>(array: T[], from: number, to: number) {
	const result = [...array];
	result.splice(to, 0, result.splice(from, 1)[0]);

	return result;
}

// --- drag and drop, standing in for the React build's dnd-kit setup (pointer within collisions, a drag overlay, sortable rows) ---

interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

interface ActiveDrag {
	id: string;
	rect: Rect;
}

interface FlowDnd {
	describedById: string;
	activeId: Accessor<string | null>;
	overId: Accessor<string | null>;
	overlay: Accessor<{ rect: Rect; delta: Point } | null>;
	registerDroppable: (id: string, element: HTMLElement) => () => void;
	startPointerDrag: (
		event: PointerEvent,
		id: string,
		element: HTMLElement,
	) => void;
	handleKeyDown: (
		event: KeyboardEvent,
		id: string,
		element: HTMLElement,
	) => void;
	transformOf: (id: string) => Point | null;
	transitionOf: (section: Section) => string | undefined;
	Markup: () => JSX.Element;
}

const FlowDndContext = createContext<FlowDnd>();

function useDroppable(
	id: Accessor<string>,
	element: () => HTMLElement | undefined,
) {
	const dnd = useContext(FlowDndContext);

	createEffect(id, (currentId) => {
		const node = element();
		if (!node) return;

		return dnd.registerDroppable(currentId, node);
	});
}

function draggableAttributes(
	describedById: string,
	isDragging: Accessor<boolean>,
	roleDescription: "draggable" | "sortable",
) {
	return {
		role: "button",
		tabindex: 0,
		"aria-disabled": "false",
		get "aria-pressed"() {
			return isDragging() ? "true" : undefined;
		},
		"aria-roledescription": roleDescription,
		"aria-describedby": describedById,
	} as const;
}

function createFlowDnd(handlers: {
	onDragStart: (activeId: string) => void;
	onDragOver: (activeId: string, overId: string | null) => void;
	onDragEnd: (activeId: string, overId: string | null) => void;
	onDragCancel: () => void;
	sortableIdsOf: (section: Section) => string[];
}): FlowDnd {
	const accessibility = createDndAccessibility();
	const droppables = new Map<string, HTMLElement>();
	const [active, setActive] = createSignal<ActiveDrag | null>(null);
	const [delta, setDelta] = createSignal<Point>({ x: 0, y: 0 });
	const [overId, setOverId] = createSignal<string | null>(null);
	const [rects, setRects] = createSignal<Map<string, Rect>>(new Map());

	// plain copies for the handlers, as signal reads lag their writes until the next flush
	let drag: ActiveDrag | null = null;
	let dragOverId: string | null = null;
	let stopPointerTracking: (() => void) | undefined;

	onSettled(() => () => stopPointerTracking?.());

	const measure = () => {
		const measured = new Map<string, Rect>();
		for (const [id, element] of droppables) {
			measured.set(id, layoutRect(element));
		}
		setRects(measured);

		return measured;
	};

	/** dnd-kit's `pointerWithin`: the droppables under the pointer, the one whose corners are closest to it first. */
	const detectOver = (pointer: Point | null) => {
		if (!pointer) return null;

		const measured = measure();
		let closest: { id: string; distance: number } | null = null;
		for (const [id, rect] of measured) {
			const isWithin =
				pointer.x >= rect.left &&
				pointer.x <= rect.left + rect.width &&
				pointer.y >= rect.top &&
				pointer.y <= rect.top + rect.height;
			if (!isWithin) continue;

			const distance = cornersDistance(pointer, rect);
			if (!closest || distance < closest.distance) {
				closest = { id, distance };
			}
		}

		return closest?.id ?? null;
	};

	const updateOver = (pointer: Point | null) => {
		const current = drag;
		if (!current) return;

		const nextOverId = detectOver(pointer);
		if (nextOverId === dragOverId) return;

		dragOverId = nextOverId;
		setOverId(nextOverId);
		accessibility.announce(announcements.dragOver(current.id, nextOverId));
		handlers.onDragOver(current.id, nextOverId);
	};

	const start = (id: string, element: HTMLElement) => {
		const started = { id, rect: layoutRect(element) };
		drag = started;
		dragOverId = null;
		setActive(started);
		setDelta({ x: 0, y: 0 });
		setOverId(null);
		measure();
		accessibility.announce(announcements.dragStart(id));
		handlers.onDragStart(id);
	};

	const finish = (outcome: "end" | "cancel") => {
		const current = drag;
		const finalOverId = dragOverId;
		drag = null;
		dragOverId = null;
		setActive(null);
		setOverId(null);
		setDelta({ x: 0, y: 0 });
		if (!current) return;

		if (outcome === "cancel") {
			accessibility.announce(announcements.dragCancel(current.id));
			handlers.onDragCancel();
			return;
		}

		accessibility.announce(announcements.dragEnd(current.id, finalOverId));
		handlers.onDragEnd(current.id, finalOverId);
	};

	const startPointerDrag = (
		event: PointerEvent,
		id: string,
		element: HTMLElement,
	) => {
		stopPointerTracking?.();
		stopPointerTracking = trackPointerDrag(
			event,
			{
				onStart: (startDelta, point) => {
					start(id, element);
					setDelta(startDelta);
					updateOver(point);
				},
				onMove: (moveDelta, point) => {
					if (!drag) return;
					setDelta(moveDelta);
					updateOver(point);
				},
				onEnd: () => finish("end"),
				onCancel: () => finish("cancel"),
			},
			{ distance: POINTER_ACTIVATION_DISTANCE_PX },
		);
	};

	// a keyboard drag has no pointer, so dnd-kit's pointer based detection never finds a target: it picks up and drops in place
	const handleKeyDown = (
		event: KeyboardEvent,
		id: string,
		element: HTMLElement,
	) => {
		const current = drag;

		if (!current) {
			if (event.code === "Space" || event.code === "Enter") {
				event.preventDefault();
				start(id, element);
			}
			return;
		}
		if (current.id !== id) return;

		if (event.code === "Space" || event.code === "Enter") {
			event.preventDefault();
			finish("end");
			return;
		}
		if (event.code === "Escape") {
			event.preventDefault();
			finish("cancel");
		}
	};

	const sectionOf = (id: string) =>
		id.startsWith("row-preSet-")
			? "preSet"
			: id.startsWith("row-postGame-")
				? "postGame"
				: null;

	/** dnd-kit's `verticalListSortingStrategy` with a drag overlay: the dragged row takes the spot it would drop into, the rows in between make room. */
	const transforms = createMemo(() => {
		const current = active();
		const over = overId();
		const result = new Map<string, Point>();
		const section = current ? sectionOf(current.id) : null;
		if (!current || !over || !section) return result;

		const ids = handlers.sortableIdsOf(section);
		const activeIndex = ids.indexOf(current.id);
		const overIndex = ids.indexOf(over);
		if (activeIndex === -1 || overIndex === -1) return result;

		const measured = rects();
		const rowRects = ids.map((id) => measured.get(id));
		const activeRect = rowRects[activeIndex];
		if (!activeRect) return result;

		for (const [index, id] of ids.entries()) {
			if (index === activeIndex) {
				const overRect = rowRects[overIndex];
				if (!overRect) continue;
				result.set(id, {
					x: 0,
					y:
						activeIndex < overIndex
							? overRect.top +
								overRect.height -
								(activeRect.top + activeRect.height)
							: overRect.top - activeRect.top,
				});
				continue;
			}

			const gap = itemGap(rowRects, index, activeIndex);
			if (index > activeIndex && index <= overIndex) {
				result.set(id, { x: 0, y: -activeRect.height - gap });
			} else if (index < activeIndex && index >= overIndex) {
				result.set(id, { x: 0, y: activeRect.height + gap });
			} else {
				result.set(id, { x: 0, y: 0 });
			}
		}

		return result;
	});

	const overlay = createMemo(() => {
		const current = active();
		if (!current) return null;

		return { rect: current.rect, delta: delta() };
	});

	return {
		describedById: accessibility.describedById,
		activeId: () => active()?.id ?? null,
		overId,
		overlay,
		registerDroppable: (id, element) => {
			droppables.set(id, element);

			return () => {
				if (droppables.get(id) === element) droppables.delete(id);
			};
		},
		startPointerDrag,
		handleKeyDown,
		transformOf: (id) => transforms().get(id) ?? null,
		transitionOf: (section) => {
			const current = active();
			return current && sectionOf(current.id) === section
				? SORTING_TRANSITION
				: undefined;
		},
		Markup: accessibility.Markup,
	};
}

/** The element's rect without the transform it is displaced by while sorting. */
function layoutRect(element: HTMLElement): Rect {
	const rect = element.getBoundingClientRect();
	const transform = getComputedStyle(element).transform;
	const matrix =
		transform && transform !== "none" ? new DOMMatrix(transform) : null;

	return {
		left: rect.left - (matrix?.e ?? 0),
		top: rect.top - (matrix?.f ?? 0),
		width: rect.width,
		height: rect.height,
	};
}

function cornersDistance(point: Point, rect: Rect) {
	const corners = [
		{ x: rect.left, y: rect.top },
		{ x: rect.left + rect.width, y: rect.top },
		{ x: rect.left, y: rect.top + rect.height },
		{ x: rect.left + rect.width, y: rect.top + rect.height },
	];

	return corners.reduce(
		(sum, corner) => sum + Math.hypot(corner.x - point.x, corner.y - point.y),
		0,
	);
}

function itemGap(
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
			? currentRect.top - (previousRect.top + previousRect.height)
			: nextRect
				? nextRect.top - (currentRect.top + currentRect.height)
				: 0;
	}

	return nextRect
		? nextRect.top - (currentRect.top + currentRect.height)
		: previousRect
			? currentRect.top - (previousRect.top + previousRect.height)
			: 0;
}
