import { tz } from "@date-fns/tz";
import type { JSX } from "@solidjs/web";
import { isSameDay } from "date-fns";
import type { TFunction } from "i18next";
import * as R from "remeda";
import {
	createMemo,
	createSignal,
	For,
	flush,
	Match,
	onSettled,
	Repeat,
	Show,
	Switch,
} from "solid-js";
import {
	type ActivationConstraint,
	announcements,
	createDndAccessibility,
	type Point,
	trackPointerDrag,
} from "~/components/DragAndDrop";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouSwitch } from "~/components/elements/Switch";
import { FormMessage } from "~/components/FormMessage";
import { ArrowRight, Plus, Trash, X } from "~/components/icons/lucide";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import {
	useFieldRevealer,
	useFormFieldContext,
	useFormWallClockZone,
} from "~/form/SendouForm";
import type { ArrayItemRenderContext } from "~/form/types";
import { errorMessageId, setNestedValue } from "~/form/utils";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	type BracketFormValue,
	type ProgressionFormValue,
	sourceBracketHasEarlyAdvance,
} from "../calendar-progression-form";
import * as BracketBuilder from "../core/BracketBuilder";
import styles from "./BracketProgressionBuilder.module.css";
import { BracketFields } from "./BracketProgressionFormFields";

// keep in sync with the card and column sizes in the CSS module
const CARD_WIDTH = 224;
const CARD_MIN_HEIGHT = 104;
const COLUMN_GAP = 128;
const ROW_GAP = 16;
const COLUMN_HEADER_HEIGHT = 64;
const BOARD_PADDING = 12;
const LANE_HEIGHT = 36;
const BOARD_DIMENSIONS: BracketBuilder.BoardDimensions = {
	cardWidth: CARD_WIDTH,
	minCardHeight: CARD_MIN_HEIGHT,
	columnGap: COLUMN_GAP,
	rowGap: ROW_GAP,
	headerHeight: COLUMN_HEADER_HEIGHT,
	padding: BOARD_PADDING,
	laneHeight: LANE_HEIGHT,
};
const MOUSE_DRAG_DISTANCE = 4;
const TOUCH_DRAG_DELAY_MS = 200;
const TOUCH_DRAG_TOLERANCE = 5;
const MOUSE_ACTIVATION: ActivationConstraint = {
	distance: MOUSE_DRAG_DISTANCE,
};
// a delay so that swiping the board still scrolls it
const TOUCH_ACTIVATION: ActivationConstraint = {
	delay: TOUCH_DRAG_DELAY_MS,
	tolerance: TOUCH_DRAG_TOLERANCE,
};
/** dnd-kit's auto scroll: the edge share of a scroll container that scrolls it, at up to this many px per 5ms. */
const AUTO_SCROLL_EDGE_SHARE = 0.2;
const AUTO_SCROLL_ACCELERATION = 10;
const AUTO_SCROLL_INTERVAL_MS = 5;
const OVERLAY_Z_INDEX = "999";

const BRACKET_TYPE_SHORT: Record<BracketFormValue["type"], string> = {
	single_elimination: "SE",
	double_elimination: "DE",
	round_robin: "RR",
	swiss: "SW",
};

type Selection =
	| { kind: "bracket"; bracketIdx: number }
	| { kind: "connection"; toIdx: number; sourceIdx: number };

type DragData =
	| { kind: "move"; bracketIdx: number }
	| { kind: "connect"; fromIdx: number };

type DropData =
	| { kind: "column"; column: number }
	| { kind: "card"; bracketIdx: number };

interface MoveTarget {
	column: number;
	/** Bracket of the column the moved one goes above, null = to the bottom */
	beforeIdx: number | null;
}

type ActiveDrag =
	| {
			kind: "move";
			bracketIdx: number;
			/** Where in the card the pointer grabbed it, from its top */
			grabOffsetY: number;
			target: MoveTarget | null;
	  }
	| {
			kind: "connect";
			fromIdx: number;
			/** Where in the port the pointer grabbed it, from its center */
			grabOffset: { x: number; y: number };
			delta: { x: number; y: number };
			hoveredIdx: number | null;
	  };

interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

interface Droppable {
	id: string;
	data: DropData;
}

/** A pointer drag in progress, once its activation constraint was met. */
interface DragSession {
	id: string;
	data: DragData;
	startBoardRect: Rect;
	pointer: Point;
	pointerDelta: Point;
	/** Pointer movement plus how far scrolling moved the board, in board pixels as dnd-kit's `delta` */
	delta: Point;
	over: Droppable | null;
}

type RegisterDroppable = (
	id: string,
	data: DropData,
	element: HTMLElement,
) => () => void;

/**
 * Bracket progression as columns of bracket cards joined by lines: starting brackets first, each follow-up
 * right of the brackets it takes teams from. One bracket or line at a time is edited in the side panel.
 */
export function BracketProgressionBuilder(props: { isInvitational: boolean }) {
	const { t } = useTranslation(["calendar", "common", "forms"]);
	const wallClockZone = useFormWallClockZone();
	const { formatter: startTimeFormatter, timeZone } = useDateTimeFormat(() => ({
		weekday: "short",
		hour: "numeric",
		minute: "2-digit",
		timeZone: wallClockZone(),
	}));
	const { formatter: startDateTimeFormatter } = useDateTimeFormat(() => ({
		weekday: "short",
		day: "numeric",
		month: "short",
		hour: "numeric",
		minute: "2-digit",
		timeZone: wallClockZone(),
	}));
	const form = useFormFieldContext();
	const values = createMemo(() => builderValuesOf(form.values()));
	// handlers act on what the form holds now, also right after a write of the same handler
	const latestValues = () => builderValuesOf(form.values());

	const [selection, setSelection] = createSignal<Selection | null>(null);
	const [minColumns, setMinColumns] = createSignal<Array<number | undefined>>(
		[],
	);
	const [linkFromIdx, setLinkFromIdx] = createSignal<number | null>(null);
	const [notice, setNotice] = createSignal<string | null>(null);
	const [activeDrag, setActiveDrag] = createSignal<ActiveDrag | null>(null);
	const [hoveredLineKey, setHoveredLineKey] = createSignal<string | null>(null);
	const [cardHeights, setCardHeights] = createSignal<Array<number | undefined>>(
		[],
	);
	const [overlay, setOverlay] = createSignal<{
		rect: Rect;
		delta: Point;
	} | null>(null);
	let builderElement: HTMLElement | undefined;
	let scrollerElement: HTMLDivElement | undefined;
	let boardElement: HTMLDivElement | undefined;
	let panelElement: HTMLElement | undefined;

	const accessibility = createDndAccessibility();
	const droppables = new Map<
		string,
		{ data: DropData; element: HTMLElement }
	>();
	const capturedPointerDowns = new WeakSet<Event>();
	// the drag as last written, signal reads lag writes until the next flush
	let latestDrag: ActiveDrag | null = null;
	let dragSession: DragSession | null = null;
	let stopDragTracking: (() => void) | undefined;
	let autoScrollFrame: number | undefined;

	const writeActiveDrag = (drag: ActiveDrag | null) => {
		latestDrag = drag;
		setActiveDrag(drag);
	};

	onSettled(() => () => {
		stopDragTracking?.();
		if (autoScrollFrame !== undefined) cancelAnimationFrame(autoScrollFrame);
	});

	useFieldRevealer((fieldName) => {
		const match = fieldName.match(
			/^(brackets|progression)\[(\d+)\](?:\.sources\[(\d+)\])?/,
		);
		if (!match) return;

		const bracketIdx = Number(match[2]);
		const firstIncoming = BracketBuilder.connections(latestValues()).find(
			(line) => line.toIdx === bracketIdx,
		);
		if (match[1] === "progression" && match[3] !== undefined) {
			setSelection({
				kind: "connection",
				toIdx: bracketIdx,
				sourceIdx: Number(match[3]),
			});
		} else if (match[1] === "progression" && firstIncoming) {
			// errors of the sources as a whole are shown with the bracket's lines
			setSelection({
				kind: "connection",
				toIdx: bracketIdx,
				sourceIdx: firstIncoming.sourceIdx,
			});
		} else {
			setSelection({ kind: "bracket", bracketIdx });
		}
	});

	const errors = createMemo(
		() =>
			({ ...form.clientErrors(), ...form.serverErrors() }) as Record<
				string,
				string | undefined
			>,
	);
	const errorKeys = createMemo(() =>
		Object.keys(errors()).filter((key) => errors()[key]),
	);

	const setPlacements = (
		line: BracketBuilder.Connection,
		placements: string,
	) => {
		const name = `progression[${line.toIdx}].sources[${line.sourceIdx}].placements`;
		const updatedFormValues = setNestedValue(form.values(), name, placements);
		// fewer teams moving on can leave the brackets after with fewer placements
		const fitted = BracketBuilder.fitPlacementsToSources({
			brackets: latestValues().brackets,
			progression: updatedFormValues.progression as ProgressionFormValue[],
		});
		form.setValue("progression", fitted.progression);
		form.clearServerError(name);
		if (form.hasSubmitted()) {
			form.revalidateAll({
				...updatedFormValues,
				progression: fitted.progression,
			});
		}
	};

	const commit = (newValues: BracketBuilder.BuilderValues) => {
		const formValues = form.values();
		const fitted = BracketBuilder.fitPlacementsToSources(newValues);
		form.setValue("brackets", fitted.brackets);
		form.setValue("progression", fitted.progression);
		form.clearServerError("brackets");
		form.clearServerError("progression");
		if (form.hasSubmitted()) form.revalidateAll({ ...formValues, ...fitted });
	};

	// format and settings fields write the form values themselves, so the latest values are read
	const fitPlacementsToBracketSettings = () => {
		const formValues = form.values();
		const latest: BracketBuilder.BuilderValues = {
			brackets: formValues.brackets as BracketFormValue[],
			progression: formValues.progression as ProgressionFormValue[],
		};
		const fitted = BracketBuilder.fitPlacementsToSources(latest);
		if (fitted === latest) return;

		form.setValue("progression", fitted.progression);
		form.clearServerError("progression");
		if (form.hasSubmitted()) {
			form.revalidateAll({ ...formValues, progression: fitted.progression });
		}
	};

	const isOnTournamentStartDay = (date: Date) => {
		const tournamentStartTime = form.values().startTime;
		if (!(tournamentStartTime instanceof Date)) return false;

		const zone = timeZone();
		return isSameDay(date, tournamentStartTime, {
			in: zone ? tz(zone) : undefined,
		});
	};

	const bracketColumns = createMemo(() =>
		BracketBuilder.columns(values(), minColumns()),
	);
	const lines = createMemo(() => BracketBuilder.connections(values()));
	const maxTeamCounts = createMemo(() =>
		BracketBuilder.maxTeamCounts(values()),
	);
	const canAddBracket = () =>
		values().brackets.length < TOURNAMENT.MAX_BRACKETS_PER_TOURNAMENT;
	const usedColumnCount = () =>
		Math.max(1, ...bracketColumns().map((c) => c + 1));
	const columnCount = () => usedColumnCount() + 1;

	const layout = createMemo(() =>
		BracketBuilder.boardLayout(
			values(),
			bracketColumns(),
			BOARD_DIMENSIONS,
			cardHeights(),
		),
	);
	const positions = () => layout().cards;
	const boardWidth = () =>
		BOARD_PADDING * 2 +
		columnCount() * CARD_WIDTH +
		(columnCount() - 1) * COLUMN_GAP;
	const boardHeight = () => Math.max(360, layout().height + 48);

	const bracketName = (bracketIdx: number) =>
		values().brackets[bracketIdx]?.name || t("calendar:builder.unnamed");

	// on narrow screens the panel is below the board, maybe out of view
	const selectAndShowPanel = (newSelection: Selection) => {
		setSelection(newSelection);
		flush();
		scrollToStartIfOutOfView(panelElement);
	};

	const closePanel = () => {
		setSelection(null);
		flush();
		if (builderElement && builderElement.getBoundingClientRect().top < 0) {
			builderElement.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	};

	const scrollColumnIntoBoardView = (column: number) => {
		const scroller = scrollerElement;
		if (!scroller) return;

		const cardLeft = BOARD_PADDING + column * (CARD_WIDTH + COLUMN_GAP);
		const isVisible =
			cardLeft >= scroller.scrollLeft &&
			cardLeft + CARD_WIDTH <= scroller.scrollLeft + scroller.clientWidth;
		if (isVisible) return;

		scroller.scrollTo({ left: cardLeft - BOARD_PADDING, behavior: "smooth" });
	};

	const addBracket = () => {
		const current = latestValues();
		const newBracketIdx = current.brackets.length;
		const result = BracketBuilder.addBracket(
			current,
			BracketBuilder.defaultBracketName(current, (number) =>
				t("calendar:builder.defaultBracketName", { number }),
			),
			minColumns(),
		);
		commit(result.values);
		setMinColumns((prev) => {
			const next = [...prev];
			next[newBracketIdx] = result.column > 0 ? result.column : undefined;
			return next;
		});
		setNotice(null);
		selectAndShowPanel({ kind: "bracket", bracketIdx: newBracketIdx });
		scrollColumnIntoBoardView(result.column);
	};

	const moveBracket = (bracketIdx: number, target: MoveTarget) => {
		const current = latestValues();
		const result = BracketBuilder.moveBracket(
			current,
			bracketIdx,
			target,
			minColumns(),
		);
		const bracketCount = current.brackets.length;
		commit(result.values);
		setMinColumns((prev) => {
			const next = [...prev];
			next[bracketIdx] = target.column > 0 ? target.column : undefined;
			return reindexed(next, bracketCount, result.newIdxOf);
		});
		setCardHeights((prev) => reindexed(prev, bracketCount, result.newIdxOf));
		setHoveredLineKey(null);
		setLinkFromIdx((prev) => (prev === null ? null : result.newIdxOf(prev)));
		setSelection({ kind: "bracket", bracketIdx: result.newIdxOf(bracketIdx) });
		setNotice(
			bracketIdx === 0
				? t("calendar:builder.notice.FIRST_BRACKET")
				: result.removedConnectionCount > 0
					? t("calendar:builder.notice.removedConnections")
					: null,
		);
	};

	const connect = (fromIdx: number, toIdx: number) => {
		setLinkFromIdx(null);
		const result = BracketBuilder.connect(
			latestValues(),
			fromIdx,
			toIdx,
			minColumns(),
		);
		if (result.error) {
			setNotice(t(`calendar:builder.notice.${result.error}`));
			return;
		}

		commit(result.values);
		const line = BracketBuilder.connections(result.values).find(
			(candidate) => candidate.fromIdx === fromIdx && candidate.toIdx === toIdx,
		);
		setNotice(null);
		if (line) {
			selectAndShowPanel({
				kind: "connection",
				toIdx,
				sourceIdx: line.sourceIdx,
			});
		}
	};

	const removeBracket = (bracketIdx: number) => {
		commit(BracketBuilder.removeBracket(latestValues(), bracketIdx));
		setMinColumns((prev) => prev.filter((_, idx) => idx !== bracketIdx));
		setNotice(null);
		closePanel();
	};

	const canConnect = (fromIdx: number, toIdx: number) =>
		BracketBuilder.connectError(values(), fromIdx, toIdx, minColumns()) ===
		null;

	const handleDragStart = (
		data: DragData,
		activeRect: Rect,
		activatorPoint: Point,
		activatorTarget: EventTarget | null,
	) => {
		setNotice(null);

		if (data.kind === "move") {
			writeActiveDrag({
				kind: "move",
				bracketIdx: data.bracketIdx,
				grabOffsetY: activatorPoint.y - activeRect.top,
				target: null,
			});
			return;
		}

		setLinkFromIdx(null);
		const port =
			activatorTarget instanceof Element
				? activatorTarget.closest("button")
				: null;
		const portRect = port?.getBoundingClientRect();
		writeActiveDrag({
			kind: "connect",
			fromIdx: data.fromIdx,
			grabOffset: portRect
				? {
						x: activatorPoint.x - (portRect.left + portRect.width / 2),
						y: activatorPoint.y - (portRect.top + portRect.height / 2),
					}
				: { x: 0, y: 0 },
			delta: { x: 0, y: 0 },
			hoveredIdx: null,
		});
	};

	const handleDragMove = (over: DropData | undefined, delta: Point) => {
		const current = latestDrag;

		if (current?.kind === "move") {
			const target = moveTargetOf(current, over, delta.y);
			if (!R.isDeepEqual(target, current.target)) {
				writeActiveDrag({ ...current, target });
			}
			return;
		}

		if (current?.kind === "connect") {
			writeActiveDrag({
				...current,
				delta,
				hoveredIdx:
					over?.kind === "card" && canConnect(current.fromIdx, over.bracketIdx)
						? over.bracketIdx
						: null,
			});
		}
	};

	const handleDragEnd = (
		data: DragData,
		over: DropData | undefined,
		delta: Point,
	) => {
		const drag = latestDrag;
		writeActiveDrag(null);
		if (!over) return;

		if (data.kind === "connect") {
			if (over.kind === "card" && canConnect(data.fromIdx, over.bracketIdx)) {
				connect(data.fromIdx, over.bracketIdx);
			}
			return;
		}

		if (drag?.kind !== "move") return;

		const target = moveTargetOf(drag, over, delta.y);
		if (target && !isCurrentPlace(drag.bracketIdx, target)) {
			moveBracket(drag.bracketIdx, target);
		}
	};

	// cards of a column are in index order, so the target is above the first card whose middle is below the pointer
	const moveTargetOf = (
		drag: Extract<ActiveDrag, { kind: "move" }>,
		over: DropData | undefined,
		deltaY: number,
	): MoveTarget | null => {
		if (!over) return null;

		const columns = bracketColumns();
		const cards = positions();
		const column =
			over.kind === "column" ? over.column : columns[over.bracketIdx];
		const pointerY = cards[drag.bracketIdx].y + drag.grabOffsetY + deltaY;
		const beforeIdx = columns.findIndex(
			(bracketColumn, idx) =>
				bracketColumn === column &&
				idx !== drag.bracketIdx &&
				// the first bracket stays at the top
				idx !== 0 &&
				cards[idx].y + cards[idx].height / 2 > pointerY,
		);

		return { column, beforeIdx: beforeIdx === -1 ? null : beforeIdx };
	};

	const aboveIdxOf = (bracketIdx: number, target: MoveTarget) =>
		bracketColumns().findLastIndex(
			(column, idx) =>
				column === target.column &&
				idx !== bracketIdx &&
				(target.beforeIdx === null || idx < target.beforeIdx),
		);

	const isCurrentPlace = (bracketIdx: number, target: MoveTarget) =>
		bracketColumns()[bracketIdx] === target.column &&
		aboveIdxOf(bracketIdx, target) < bracketIdx &&
		(target.beforeIdx === null || bracketIdx < target.beforeIdx);

	const dropIndicatorYOf = (bracketIdx: number, target: MoveTarget) => {
		const cards = positions();
		const aboveIdx = aboveIdxOf(bracketIdx, target);
		const aboveBottom =
			aboveIdx === -1 ? null : cards[aboveIdx].y + cards[aboveIdx].height;
		const belowTop =
			target.beforeIdx === null ? null : cards[target.beforeIdx].y;

		if (aboveBottom !== null && belowTop !== null) {
			return (aboveBottom + belowTop) / 2;
		}
		if (belowTop !== null) return belowTop - ROW_GAP / 2;
		if (aboveBottom !== null) return aboveBottom + ROW_GAP / 2;

		return COLUMN_HEADER_HEIGHT - ROW_GAP / 2;
	};

	const registerDroppable: RegisterDroppable = (id, data, element) => {
		droppables.set(id, { data, element });

		return () => {
			if (droppables.get(id)?.element === element) droppables.delete(id);
		};
	};

	/** dnd-kit's `pointerWithin`, a card under the pointer winning over its column. */
	const droppableAt = (point: Point): Droppable | null => {
		let columnHit: Droppable | null = null;
		for (const [id, { data, element }] of droppables) {
			const rect = element.getBoundingClientRect();
			const isWithin =
				rect.left <= point.x &&
				point.x <= rect.right &&
				rect.top <= point.y &&
				point.y <= rect.bottom;
			if (!isWithin) continue;
			if (data.kind === "card") return { id, data };

			columnHit ??= { id, data };
		}

		return columnHit;
	};

	const updateDrag = (session: DragSession) => {
		const board = boardElement?.getBoundingClientRect();
		session.delta = {
			x:
				session.pointerDelta.x +
				(board ? session.startBoardRect.left - board.left : 0),
			y:
				session.pointerDelta.y +
				(board ? session.startBoardRect.top - board.top : 0),
		};

		const over = droppableAt(session.pointer);
		if (over?.id !== session.over?.id) {
			accessibility.announce(
				announcements.dragOver(session.id, over?.id ?? null),
			);
		}
		session.over = over;

		setOverlay((prev) =>
			prev ? { ...prev, delta: session.pointerDelta } : prev,
		);
		handleDragMove(over?.data, session.delta);
	};

	const autoScroll = (lastFrameAt: number) => {
		const session = dragSession;
		if (!session) return;

		const now = performance.now();
		const intervals = (now - lastFrameAt) / AUTO_SCROLL_INTERVAL_MS;
		const containers: Array<HTMLElement | null | undefined> = [
			scrollerElement,
			document.scrollingElement as HTMLElement | null,
		];
		for (const container of containers) {
			if (!container) continue;
			if (scrollNearEdge(container, session.pointer, intervals)) {
				updateDrag(session);
				break;
			}
		}

		autoScrollFrame = requestAnimationFrame(() => autoScroll(now));
	};

	const finishDrag = (shouldDrop: boolean) => {
		const session = dragSession;
		dragSession = null;
		stopDragTracking = undefined;
		if (autoScrollFrame !== undefined) cancelAnimationFrame(autoScrollFrame);
		autoScrollFrame = undefined;
		setOverlay(null);
		if (!session) return;

		if (!shouldDrop) {
			accessibility.announce(announcements.dragCancel(session.id));
			writeActiveDrag(null);
			return;
		}

		accessibility.announce(
			announcements.dragEnd(session.id, session.over?.id ?? null),
		);
		handleDragEnd(session.data, session.over?.data, session.delta);
	};

	const startDrag = (
		event: PointerEvent,
		id: string,
		data: DragData,
		activeElement: HTMLElement,
	) => {
		if (capturedPointerDowns.has(event) || dragSession) return;

		const activatorPoint = { x: event.clientX, y: event.clientY };
		const activatorTarget = event.target;
		const stop = trackPointerDrag(
			event,
			{
				onStart: (pointerDelta, pointer) => {
					const activeRect = activeElement.getBoundingClientRect();
					const session: DragSession = {
						id,
						data,
						startBoardRect: boardElement?.getBoundingClientRect() ?? {
							left: 0,
							top: 0,
							width: 0,
							height: 0,
						},
						pointer,
						pointerDelta,
						delta: pointerDelta,
						over: null,
					};
					dragSession = session;
					handleDragStart(data, activeRect, activatorPoint, activatorTarget);
					accessibility.announce(announcements.dragStart(id));
					setOverlay({ rect: toRect(activeRect), delta: pointerDelta });
					updateDrag(session);
					const startedAt = performance.now();
					autoScrollFrame = requestAnimationFrame(() => autoScroll(startedAt));
				},
				onMove: (pointerDelta, pointer) => {
					const session = dragSession;
					if (!session) return;

					session.pointer = pointer;
					session.pointerDelta = pointerDelta;
					updateDrag(session);
				},
				onEnd: () => finishDrag(true),
				onCancel: () => finishDrag(false),
			},
			event.pointerType === "touch" ? TOUCH_ACTIVATION : MOUSE_ACTIVATION,
		);
		if (!stop) return;

		capturedPointerDowns.add(event);
		stopDragTracking?.();
		stopDragTracking = stop;
	};

	const connectDrag = () => {
		const drag = activeDrag();
		return drag?.kind === "connect" ? drag : null;
	};
	const moveDrag = createMemo(() => {
		const drag = activeDrag();
		return drag?.kind === "move" ? drag : null;
	});
	const dropIndicator = () => {
		const drag = moveDrag();
		return drag?.target && !isCurrentPlace(drag.bracketIdx, drag.target)
			? {
					x: BOARD_PADDING + drag.target.column * (CARD_WIDTH + COLUMN_GAP),
					y: dropIndicatorYOf(drag.bracketIdx, drag.target),
				}
			: null;
	};
	const linkingFromIdx = createMemo(
		() => connectDrag()?.fromIdx ?? linkFromIdx(),
	);
	const linkHoveredIdx = createMemo(() => connectDrag()?.hoveredIdx ?? null);
	const draftLine = () => {
		const drag = connectDrag();
		return drag ? draftLineOf(drag, positions()) : null;
	};

	const selectedBracketIdx = () => {
		const current = selection();
		return current?.kind === "bracket" ? current.bracketIdx : null;
	};
	const selectedLine = createMemo(() => {
		const current = selection();
		if (current?.kind !== "connection") return undefined;

		return lines().find(
			(line) =>
				line.toIdx === current.toIdx && line.sourceIdx === current.sourceIdx,
		);
	});
	const panelBracketKey = () => {
		const bracketIdx = selectedBracketIdx();
		return bracketIdx !== null && values().brackets[bracketIdx]
			? String(bracketIdx)
			: null;
	};
	const selectedLineKey = () => {
		const line = selectedLine();
		return line ? lineKey(line) : null;
	};

	const selectLine = (line: BracketBuilder.Connection) =>
		selectAndShowPanel({
			kind: "connection",
			toIdx: line.toIdx,
			sourceIdx: line.sourceIdx,
		});
	const highlightedLineKey = createMemo(() =>
		activeDrag() ? null : hoveredLineKey(),
	);
	const highlightedLine = () =>
		lines().find((line) => lineKey(line) === highlightedLineKey());

	const hasErrorWithin = (prefix: string) =>
		errorKeys().some(
			(key) =>
				key === prefix ||
				key.startsWith(`${prefix}.`) ||
				key.startsWith(`${prefix}[`),
		);

	return (
		<div class={styles.container}>
			<section
				ref={builderElement}
				class={styles.builder}
				aria-label={t("calendar:builder.label")}
			>
				<div class={styles.toolbar}>
					<SendouButton
						icon={<Plus />}
						onClick={addBracket}
						isDisabled={!canAddBracket()}
						testId="builder-add-bracket-button"
					>
						{t("calendar:builder.newBracket")}
					</SendouButton>
					{/* in the toolbar instead of above the board so that showing them doesn't push it down */}
					<Switch
						fallback={
							<span class={styles.toolbarHint}>
								<span class={styles.pointerOnly}>
									{t("calendar:builder.toolbarHint")}
								</span>
								<span class={styles.touchOnly}>
									{t("calendar:builder.toolbarHintTouch")}
								</span>
							</span>
						}
					>
						<Match when={linkFromIdx() !== null}>
							<div class={styles.linkBar} role="status">
								<span>
									{t("calendar:builder.connectHint", {
										name: bracketName(linkFromIdx() ?? 0),
									})}
								</span>
								<SendouButton
									size="small"
									variant="outlined"
									onClick={() => setLinkFromIdx(null)}
								>
									{t("common:actions.cancel")}
								</SendouButton>
							</div>
						</Match>
						<Match when={notice()}>
							<div class={styles.notice} role="status">
								<span>{notice()}</span>
								<SendouButton
									size="small"
									variant="minimal"
									icon={<X />}
									aria-label={t("common:actions.close")}
									onClick={() => setNotice(null)}
								/>
							</div>
						</Match>
					</Switch>
				</div>

				<For each={["brackets", "progression"] as const}>
					{(fieldName) => (
						<Show when={errors()[fieldName]}>
							<FormMessage id={errorMessageId(fieldName)} type="error">
								{t(errors()[fieldName] as never)}
							</FormMessage>
						</Show>
					)}
				</For>

				<div ref={scrollerElement} class={styles.scroller}>
					<div
						ref={boardElement}
						class={styles.board}
						style={{
							width: `${boardWidth()}px`,
							height: `${boardHeight()}px`,
						}}
					>
						<Repeat count={columnCount()}>
							{(column) => (
								<BuilderColumn
									column={column}
									isNewColumn={column === usedColumnCount()}
									isHovered={moveDrag()?.target?.column === column}
									height={boardHeight() - BOARD_PADDING}
									registerDroppable={registerDroppable}
								/>
							)}
						</Repeat>

						<svg
							class={styles.lines}
							width={boardWidth()}
							height={boardHeight()}
							aria-hidden="true"
						>
							<For each={lines()} keyed={lineKey}>
								{(line, lineIdx) => {
									const d = () => linePath(layout().lines[lineIdx()].points);
									const key = () => lineKey(line());

									return (
										<>
											<path
												class={[
													styles.line,
													{
														[styles.lineSelected]: selectedLine() === line(),
														[styles.lineHighlighted]:
															highlightedLineKey() === key(),
														[styles.lineError]: hasErrorWithin(
															`progression[${line().toIdx}].sources[${line().sourceIdx}]`,
														),
													},
												]}
												d={d()}
											/>
											{/* biome-ignore lint/a11y/noStaticElementInteractions: a wider target for the mouse, the line's label button does the same */}
											<path
												class={styles.lineHitArea}
												d={d()}
												onMouseEnter={() => setHoveredLineKey(key())}
												onMouseLeave={() => setHoveredLineKey(null)}
												onClick={() => selectLine(line())}
											/>
										</>
									);
								}}
							</For>
							<Show when={draftLine()}>
								{(draft) => (
									<path
										class={[styles.line, styles.lineDraft]}
										d={linePath([
											{ x: draft().startX, y: draft().startY },
											{ x: draft().endX, y: draft().endY },
										])}
									/>
								)}
							</Show>
						</svg>

						<For each={values().brackets} keyed={false}>
							{(bracket, bracketIdx) => {
								const isStarting = () =>
									BracketBuilder.isStartingBracket(values(), bracketIdx);
								const incoming = () =>
									lines().filter((line) => line.toIdx === bracketIdx);
								const isLinkTarget = () => {
									const fromIdx = linkingFromIdx();
									return fromIdx !== null && canConnect(fromIdx, bracketIdx);
								};
								const hasError = () =>
									hasErrorWithin(`brackets[${bracketIdx}]`) ||
									hasErrorWithin(`progression[${bracketIdx}]`);
								const meta = () => {
									const maxTeams = maxTeamCounts()[bracketIdx];
									return [
										...BracketBuilder.cardFacts(bracket(), {
											isStarting: isStarting(),
										}).map((fact) => cardFactText(fact, t)),
										typeof maxTeams === "number"
											? t("calendar:builder.maxTeams", { count: maxTeams })
											: null,
									].filter((text) => text !== null);
								};
								const timing = () => {
									if (isStarting()) return [];

									const startTime = bracket().startTime;
									return [
										startTime
											? (isOnTournamentStartDay(startTime)
													? startTimeFormatter()
													: startDateTimeFormatter()
												).format(startTime)
											: null,
										bracket().requiresCheckIn
											? t("calendar:builder.checkIn")
											: null,
									].filter((text) => text !== null);
								};

								return (
									<BracketCard
										bracketIdx={bracketIdx}
										position={positions()[bracketIdx]}
										onHeightChange={(height) =>
											setCardHeights((heights) => {
												if (heights[bracketIdx] === height) return heights;

												const newHeights = [...heights];
												newHeights[bracketIdx] = height;
												return newHeights;
											})
										}
										class={{
											[styles.cardSelected]:
												selectedBracketIdx() === bracketIdx,
											[styles.cardLinkTarget]: isLinkTarget(),
											[styles.cardLinkSource]: linkingFromIdx() === bracketIdx,
											[styles.cardLinkHovered]: linkHoveredIdx() === bracketIdx,
											[styles.cardLineHighlighted]:
												highlightedLine()?.fromIdx === bracketIdx ||
												highlightedLine()?.toIdx === bracketIdx,
											[styles.cardError]: hasError(),
										}}
										isDragging={moveDrag()?.bracketIdx === bracketIdx}
										hasInPort={!isStarting()}
										hasPort={
											linkingFromIdx() === null ||
											linkingFromIdx() === bracketIdx
										}
										portIsActive={linkingFromIdx() === bracketIdx}
										portLabel={t("calendar:builder.port", {
											name: bracketName(bracketIdx),
										})}
										onPortClick={() => {
											setNotice(null);
											setLinkFromIdx(
												linkFromIdx() === bracketIdx ? null : bracketIdx,
											);
										}}
										onPortPointerDown={(event, element) =>
											startDrag(
												event,
												`connect-${bracketIdx}`,
												{ kind: "connect", fromIdx: bracketIdx },
												element,
											)
										}
										onCardPointerDown={(event, element) => {
											// the first bracket stays in place
											if (bracketIdx === 0) return;

											startDrag(
												event,
												`move-${bracketIdx}`,
												{ kind: "move", bracketIdx },
												element,
											);
										}}
										registerDroppable={registerDroppable}
										onClick={() => {
											const fromIdx = linkFromIdx();
											if (fromIdx !== null) {
												connect(fromIdx, bracketIdx);
											} else {
												selectAndShowPanel({ kind: "bracket", bracketIdx });
												scrollColumnIntoBoardView(bracketColumns()[bracketIdx]);
											}
										}}
									>
										<span class={styles.cardTop}>
											<span
												class={[styles.typeBadge, styles[bracket().type]]}
												title={t(`forms:options.format.${bracket().type}`)}
											>
												{BRACKET_TYPE_SHORT[bracket().type]}
											</span>
											<span class={styles.cardName}>
												{bracketName(bracketIdx)}
											</span>
											{hasError() ? (
												<span class={styles.cardErrorBadge}>!</span>
											) : null}
										</span>
										<Show when={meta().length > 0}>
											<CardFacts texts={meta()} class={styles.cardMeta} />
										</Show>
										<Show when={timing().length > 0}>
											<CardFacts texts={timing()} class={styles.cardMeta} />
										</Show>
										<span
											class={[
												styles.cardSource,
												{
													[styles.cardSourceWarning]:
														!isStarting() && incoming().length === 0,
												},
											]}
										>
											{isStarting()
												? props.isInvitational
													? t("forms:progression.addedByOrganizer")
													: t("forms:progression.joinFromSignUp")
												: incoming().length === 0
													? t("calendar:builder.noSourcesShort")
													: incoming().length === 1
														? t("calendar:builder.fromOne", {
																name: bracketName(incoming()[0].fromIdx),
															})
														: t("calendar:builder.fromMany", {
																count: incoming().length,
															})}
										</span>
									</BracketCard>
								);
							}}
						</For>

						<Show when={dropIndicator()}>
							{(indicator) => (
								<div
									class={styles.dropIndicator}
									style={{
										left: `${indicator().x}px`,
										top: `${indicator().y}px`,
									}}
									aria-hidden="true"
								/>
							)}
						</Show>

						<For each={lines()} keyed={lineKey}>
							{(line, lineIdx) => {
								const key = () => lineKey(line());
								const isSelected = () => selectedLine() === line();
								const hasError = () =>
									hasErrorWithin(
										`progression[${line().toIdx}].sources[${line().sourceIdx}]`,
									);
								const labelAt = () => layout().lines[lineIdx()].labelAt;

								return (
									<button
										type="button"
										class={[
											styles.linePill,
											{
												[styles.linePillSelected]: isSelected(),
												[styles.linePillHighlighted]:
													highlightedLineKey() === key() && !isSelected(),
												[styles.linePillError]: hasError() && !isSelected(),
											},
										]}
										style={{
											left: `${labelAt().x}px`,
											top: `${labelAt().y}px`,
										}}
										onClick={() => selectLine(line())}
										onMouseEnter={() => setHoveredLineKey(key())}
										onMouseLeave={() => setHoveredLineKey(null)}
										onFocus={() => setHoveredLineKey(key())}
										onBlur={() => setHoveredLineKey(null)}
										aria-label={t("calendar:builder.editConnection", {
											from: bracketName(line().fromIdx),
											to: bracketName(line().toIdx),
										})}
										data-testid="builder-connection-pill"
									>
										{connectionLabel(values(), line(), t)}
									</button>
								);
							}}
						</For>
					</div>
				</div>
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
								"z-index": OVERLAY_Z_INDEX,
							}}
						>
							<Show when={moveDrag()}>
								{(drag) => (
									<div class={[styles.card, styles.cardOverlay]}>
										<span class={styles.cardButton}>
											<span class={styles.cardTop}>
												<span
													class={[
														styles.typeBadge,
														styles[values().brackets[drag().bracketIdx].type],
													]}
												>
													{
														BRACKET_TYPE_SHORT[
															values().brackets[drag().bracketIdx].type
														]
													}
												</span>
												<span class={styles.cardName}>
													{bracketName(drag().bracketIdx)}
												</span>
											</span>
										</span>
									</div>
								)}
							</Show>
						</div>
					)}
				</Show>
				<accessibility.Markup />
			</section>

			<Switch>
				<Match when={panelBracketKey()}>
					<aside
						ref={(element) => {
							panelElement = element;
						}}
						class={styles.panel}
						aria-label={t("calendar:builder.panel")}
					>
						<Show when={panelBracketKey()} keyed>
							{(key) => (
								<BracketPanel
									values={values()}
									bracketIdx={Number(key)}
									lines={lines()}
									errors={errors()}
									onClose={closePanel}
									onRemove={removeBracket}
									onFormatChange={fitPlacementsToBracketSettings}
								/>
							)}
						</Show>
					</aside>
				</Match>
				<Match when={selectedLineKey()}>
					<aside
						ref={(element) => {
							panelElement = element;
						}}
						class={styles.panel}
						aria-label={t("calendar:builder.panel")}
					>
						<Show when={selectedLineKey()} keyed>
							{(_selectedLineKey) => (
								<ConnectionPanel
									values={values()}
									line={selectedLine() as BracketBuilder.Connection}
									lines={lines()}
									errors={errors()}
									maxTeams={
										maxTeamCounts()[
											(selectedLine() as BracketBuilder.Connection).fromIdx
										]
									}
									bracketName={bracketName}
									onPlacementsChange={(placements) => {
										const line = selectedLine();
										if (line) setPlacements(line, placements);
									}}
									onClose={closePanel}
									onRemove={() => {
										const line = selectedLine();
										if (!line) return;

										commit(
											BracketBuilder.disconnect(
												latestValues(),
												line.toIdx,
												line.sourceIdx,
											),
										);
										setSelection({
											kind: "bracket",
											bracketIdx: line.toIdx,
										});
									}}
								/>
							)}
						</Show>
					</aside>
				</Match>
			</Switch>
		</div>
	);
}

/** Edits one bracket: its name, format and settings. Its connections are edited by clicking their lines. */
function BracketPanel(props: {
	values: BracketBuilder.BuilderValues;
	bracketIdx: number;
	lines: BracketBuilder.Connection[];
	errors: Record<string, string | undefined>;
	onClose: () => void;
	onRemove: (bracketIdx: number) => void;
	onFormatChange: () => void;
}) {
	const { t } = useTranslation(["calendar"]);
	const { setValue } = useFormFieldContext();

	const hasIncoming = () =>
		props.lines.some((line) => line.toIdx === props.bracketIdx);
	const sourcesErrorName = () => `progression[${props.bracketIdx}].sources`;
	// with lines the error shows in their view, see the field revealer
	const sourcesError = () =>
		hasIncoming() ? undefined : props.errors[sourcesErrorName()];

	const renderContext: ArrayItemRenderContext = {
		get index() {
			return props.bracketIdx;
		},
		get itemName() {
			return `brackets[${props.bracketIdx}]`;
		},
		get values() {
			return props.values.brackets[props.bracketIdx] as unknown as Record<
				string,
				unknown
			>;
		},
		setItemField: (fieldName, fieldValue) =>
			setValue(
				`brackets[${props.bracketIdx}].${String(fieldName)}`,
				fieldValue,
			),
		get canRemove() {
			return props.bracketIdx !== 0;
		},
		remove: () => props.onRemove(props.bracketIdx),
	};

	return (
		<div class={styles.panelContent}>
			<PanelHeader
				title={t("calendar:builder.editBracket")}
				onClose={props.onClose}
			/>
			<Show when={sourcesError()}>
				{(error) => (
					<FormMessage id={errorMessageId(sourcesErrorName())} type="error">
						{error() === "forms:errors.required" ? (
							<>
								<span class={styles.pointerOnly}>
									{t("calendar:builder.noSources")}
								</span>
								<span class={styles.touchOnly}>
									{t("calendar:builder.noSourcesTouch")}
								</span>
							</>
						) : (
							t(error() as never)
						)}
					</FormMessage>
				)}
			</Show>
			<BracketFields
				renderContext={renderContext}
				isDisabled={false}
				onFormatChange={props.onFormatChange}
			/>

			{props.bracketIdx !== 0 ? (
				<SendouButton
					variant="outlined-destructive"
					icon={<Trash />}
					onClick={() => props.onRemove(props.bracketIdx)}
					testId="builder-delete-bracket-button"
				>
					{t("calendar:builder.deleteBracket")}
				</SendouButton>
			) : null}
		</div>
	);
}

function ConnectionPanel(props: {
	values: BracketBuilder.BuilderValues;
	line: BracketBuilder.Connection;
	lines: BracketBuilder.Connection[];
	errors: Record<string, string | undefined>;
	maxTeams: number | null;
	bracketName: (bracketIdx: number) => string;
	onPlacementsChange: (placements: string) => void;
	onClose: () => void;
	onRemove: () => void;
}) {
	const { t } = useTranslation(["calendar"]);
	const source = () => props.values.brackets[props.line.fromIdx];
	const sourcesErrorName = () => `progression[${props.line.toIdx}].sources`;
	const sourcesError = () => props.errors[sourcesErrorName()];
	const placementsErrorName = () =>
		`${sourcesErrorName()}[${props.line.sourceIdx}].placements`;
	const placementsError = () => props.errors[placementsErrorName()];
	const isEarlyAdvance = () =>
		sourceBracketHasEarlyAdvance(props.values.brackets, {
			bracketIdx: String(props.line.fromIdx),
			placements: props.line.placements,
		});

	const taken = createMemo(() =>
		takenPlacements(props.lines, props.line, props.bracketName),
	);

	return (
		<div class={styles.panelContent}>
			<PanelHeader
				title={t("calendar:builder.whoMovesOn")}
				onClose={props.onClose}
			/>
			<div class={styles.route}>
				<span class={styles.routeBracket}>
					{props.bracketName(props.line.fromIdx)}
				</span>
				<ArrowRight size={14} aria-hidden="true" />
				<span class={styles.routeBracket}>
					{props.bracketName(props.line.toIdx)}
				</span>
			</div>

			<Show when={sourcesError()}>
				{(error) => (
					<FormMessage id={errorMessageId(sourcesErrorName())} type="error">
						{t(error() as never)}
					</FormMessage>
				)}
			</Show>

			<Show
				when={!isEarlyAdvance()}
				fallback={
					<div class={styles.info}>
						{t("calendar:builder.hint.earlyAdvance", {
							wins: source().advanceThreshold,
						})}
					</div>
				}
			>
				<PlacementPicker
					source={source()}
					sourceName={props.bracketName(props.line.fromIdx)}
					maxTeams={props.maxTeams}
					placements={props.line.placements}
					taken={taken()}
					onChange={props.onPlacementsChange}
				/>
				<Show when={placementsError()}>
					{(error) => (
						<FormMessage
							id={errorMessageId(placementsErrorName())}
							type="error"
						>
							{t(error() as never)}
						</FormMessage>
					)}
				</Show>
			</Show>

			<SendouButton
				variant="outlined-destructive"
				icon={<Trash />}
				onClick={props.onRemove}
			>
				{t("calendar:builder.removeConnection")}
			</SendouButton>
		</div>
	);
}

/** Picks which teams of the source move on, by the round they reached rather than by placement numbers. */
function PlacementPicker(props: {
	source: BracketFormValue;
	sourceName: string;
	maxTeams: number | null;
	placements: string;
	taken: TakenPlacements;
	onChange: (placements: string) => void;
}) {
	const { t } = useTranslation(["calendar"]);
	const parsed = createMemo(
		() =>
			Progression.parsePlacements(props.placements) ?? {
				placements: [],
				rest: false,
			},
	);
	const knockedOutRounds = createMemo(() =>
		BracketBuilder.knockedOutRoundOptions(props.source),
	);
	const isKnockedOut = () =>
		knockedOutRounds().length > 0 &&
		parsed().placements.some((placement) => placement < 0);
	const picked = createMemo(() => new Set(parsed().placements));
	const highestPick = () => Math.max(0, ...parsed().placements);
	const tiers = createMemo(() =>
		BracketBuilder.placementTiers(props.source, props.maxTeams),
	);
	const firstFreeTier = () =>
		tiers().find((tier) => !props.taken.nameOf(tier.placement));
	const isRoundRobin = () => props.source.type === "round_robin";

	const setPicks = (newPicks: number[], rest: boolean) =>
		props.onChange(
			Progression.placementsToString(
				newPicks.toSorted((a, b) => a - b),
				rest && newPicks.length > 0,
			),
		);

	const restSwitch = () => (
		<SendouSwitch
			isSelected={parsed().rest}
			onChange={(isSelected) => setPicks([...picked()], isSelected)}
			isDisabled={
				!parsed().rest &&
				(picked().size === 0 || props.taken.isAnyAfter(highestPick()))
			}
			size="small"
		>
			<span class={styles.switchText}>
				<span>{t("calendar:builder.restPlacements")}</span>
				<span class={styles.switchInfo}>
					{t("calendar:builder.restPlacementsInfo")}
				</span>
			</span>
		</SendouSwitch>
	);

	const modeSwitcher = () => (
		<Show when={knockedOutRounds().length > 0}>
			<SendouChipRadioGroup>
				<SendouChipRadio
					name="placement-mode"
					value="top"
					checked={!isKnockedOut()}
					onChange={() => {
						const tier = firstFreeTier();
						props.onChange(tier ? String(tier.placement) : "");
					}}
				>
					{t("calendar:builder.mode.top")}
				</SendouChipRadio>
				<SendouChipRadio
					name="placement-mode"
					value="knockedOut"
					checked={isKnockedOut()}
					onChange={() => props.onChange("-1,-2")}
				>
					{t("calendar:builder.mode.knockedOut")}
				</SendouChipRadio>
			</SendouChipRadioGroup>
		</Show>
	);

	const knockedOutRoundsPicked = () =>
		Math.max(...parsed().placements.map(Math.abs));

	const swissFrom = () =>
		parsed().placements.length > 0 ? Math.min(...picked()) : 1;
	const swissTo = () =>
		parsed().placements.length > 0 ? highestPick() : swissFrom();
	const range = (start: number, end: number) =>
		Array.from({ length: end - start + 1 }, (_, idx) => start + idx);

	return (
		<Switch
			fallback={
				<div class={styles.panelGroup}>
					{modeSwitcher()}
					{isRoundRobin() ? null : (
						<FormMessage type="info">
							{BracketBuilder.isGrouped(props.source)
								? t("calendar:builder.hint.eliminationGroups")
								: props.maxTeams !== null
									? t("calendar:builder.hint.eliminationBounded", {
											name: props.sourceName,
											count: props.maxTeams,
										})
									: t("calendar:builder.hint.elimination")}
						</FormMessage>
					)}
					<div class={styles.tiers}>
						<For each={tiers()} keyed={(tier) => tier.placement}>
							{(tier) => {
								const isPicked = () => picked().has(tier().placement);
								const isIncludedByRest = () =>
									parsed().rest && tier().placement > highestPick();
								const takenByName = () => props.taken.nameOf(tier().placement);
								const isTaken = () => Boolean(takenByName()) && !isPicked();

								return (
									<label
										class={[
											styles.tier,
											{
												[styles.tierPicked]: isPicked() || isIncludedByRest(),
												[styles.tierTaken]: isTaken(),
											},
										]}
									>
										<input
											type="checkbox"
											checked={isPicked() || isIncludedByRest()}
											disabled={isTaken() || isIncludedByRest()}
											onChange={() =>
												setPicks(
													isPicked()
														? [...picked()].filter(
																(p) => p !== tier().placement,
															)
														: [...picked(), tier().placement],
													parsed().rest,
												)
											}
										/>
										<span class={styles.tierPlacement}>
											{t("calendar:builder.placement", {
												placement: tier().placement,
											})}
										</span>
										<span class={styles.tierDescription}>
											{isTaken()
												? t("calendar:builder.takenBy", { name: takenByName() })
												: isIncludedByRest()
													? t("calendar:builder.includedByRest")
													: t(`calendar:builder.tier.${tier().kind}`, {
															roundOf: tier().roundOf,
														})}
										</span>
										<span class={styles.tierTeams}>
											{isRoundRobin() || tier().maxTeamsPerGroup === 1
												? t("calendar:builder.tierPerGroup")
												: typeof tier().maxTeamsPerGroup === "number"
													? t("calendar:builder.tierTeamsPerGroup", {
															count: tier().maxTeamsPerGroup,
														})
													: tier().maxTeams === 1
														? t("calendar:builder.tierOneTeam")
														: t("calendar:builder.tierTeams", {
																count: tier().maxTeams,
															})}
										</span>
									</label>
								);
							}}
						</For>
					</div>
					{/* round robin tiers already list every placement a group can have, kept to let a saved "+" be turned off */}
					{isRoundRobin() && !parsed().rest ? null : restSwitch()}
				</div>
			}
		>
			<Match when={isKnockedOut()}>
				<div class={styles.panelGroup}>
					{modeSwitcher()}
					<FormMessage type="info">
						{t("calendar:builder.hint.knockedOut")}
					</FormMessage>
					<div class={styles.tiers} role="radiogroup">
						<For each={knockedOutRounds()}>
							{(roundCount) => (
								<label class={styles.tier}>
									<input
										type="radio"
										name="knocked-out-rounds"
										checked={knockedOutRoundsPicked() === roundCount}
										onChange={() =>
											props.onChange(
												Progression.placementsToString(
													Array.from(
														{ length: roundCount },
														(_, idx) => -(idx + 1),
													),
												),
											)
										}
									/>
									<span class={styles.tierPlacement}>
										{roundCount === 1
											? t("calendar:builder.knockedOutFirst")
											: t("calendar:builder.knockedOutRounds", {
													count: roundCount,
												})}
									</span>
								</label>
							)}
						</For>
					</div>
				</div>
			</Match>
			<Match when={props.source.type === "swiss"}>
				<div class={styles.panelGroup}>
					<FormMessage type="info">
						{Number(props.source.groupCount) > 1
							? t("calendar:builder.hint.swissGroups", {
									count: Number(props.source.groupCount),
								})
							: t("calendar:builder.hint.swiss", { name: props.sourceName })}
					</FormMessage>
					<div class={styles.rangeInputs}>
						<label>
							{t("calendar:builder.fromPlace")}
							<PlaceInput
								min={1}
								value={swissFrom()}
								onCommit={(start) =>
									setPicks(
										range(start, Math.max(start, swissTo())),
										parsed().rest,
									)
								}
							/>
						</label>
						<label>
							{t("calendar:builder.toPlace")}
							<PlaceInput
								min={swissFrom()}
								value={swissTo()}
								disabled={parsed().rest}
								onCommit={(end) =>
									setPicks(range(swissFrom(), end), parsed().rest)
								}
							/>
						</label>
					</div>
					{restSwitch()}
				</div>
			</Match>
		</Switch>
	);
}

function PlaceInput(props: {
	value: number;
	min: number;
	disabled?: boolean;
	onCommit: (value: number) => void;
}) {
	const [draft, setDraft] = createSignal<string | null>(null);

	const parse = (raw: string) => {
		const parsed = Number(raw);
		return raw !== "" && Number.isInteger(parsed) ? parsed : null;
	};

	return (
		<input
			type="number"
			min={props.min}
			value={draft() ?? props.value}
			disabled={props.disabled}
			onInput={(event) => {
				const raw = event.currentTarget.value;
				setDraft(raw);
				const parsed = parse(raw);
				if (parsed !== null && parsed >= props.min) props.onCommit(parsed);
			}}
			onBlur={() => {
				const current = draft();
				if (current === null) return;
				const parsed = parse(current);
				const clamped = Math.max(props.min, parsed ?? props.value);
				if (clamped !== props.value) props.onCommit(clamped);
				setDraft(null);
			}}
		/>
	);
}

function PanelHeader(props: { title: string; onClose: () => void }) {
	const { t } = useTranslation(["common"]);

	return (
		<div class={styles.panelHeader}>
			<h3 class={styles.panelTitle}>{props.title}</h3>
			<SendouButton
				size="small"
				variant="minimal"
				icon={<X />}
				aria-label={t("common:actions.close")}
				onClick={props.onClose}
			/>
		</div>
	);
}

/** Short description of who moves along a line, e.g. "Top 4" or "Top 2 / group". */
function connectionLabel(
	values: BracketBuilder.BuilderValues,
	line: BracketBuilder.Connection,
	t: TFunction<["calendar"]>,
) {
	const source = values.brackets[line.fromIdx];
	if (
		sourceBracketHasEarlyAdvance(values.brackets, {
			bracketIdx: String(line.fromIdx),
			placements: line.placements,
		})
	) {
		return t("calendar:builder.label.earlyAdvancers", {
			wins: source.advanceThreshold,
		});
	}

	const parsed = Progression.parsePlacements(line.placements);
	if (!parsed) return line.placements;
	if (parsed.placements.length === 0) return t("calendar:builder.label.pick");

	const placements = parsed.placements.toSorted((a, b) => a - b);
	if (placements[0] < 0) {
		const rounds = Math.max(...placements.map(Math.abs));
		return rounds === 1
			? t("calendar:builder.label.knockedOutFirst")
			: t("calendar:builder.label.knockedOut", { count: rounds });
	}

	const isTopRun =
		!parsed.rest && placements.every((placement, idx) => placement === idx + 1);
	const asText = Progression.placementsToString(placements, parsed.rest);

	if (source.type === "round_robin") {
		if (isTopRun && placements.length === 1) {
			return t("calendar:builder.label.groupWinners");
		}
		return isTopRun
			? t("calendar:builder.label.groupTop", { count: placements.length })
			: t("calendar:builder.label.perGroup", { placements: asText });
	}

	if (!isTopRun) return asText;

	if (source.type === "swiss") {
		return t("calendar:builder.label.top", { count: placements.length });
	}

	const pickedTiers = BracketBuilder.placementTiers(source).filter((tier) =>
		placements.includes(tier.placement),
	);

	if (BracketBuilder.isGrouped(source)) {
		const topTeams = R.sumBy(pickedTiers, (tier) => tier.maxTeamsPerGroup ?? 0);
		return topTeams === 1
			? t("calendar:builder.label.groupWinners")
			: t("calendar:builder.label.groupTop", { count: topTeams });
	}

	return t("calendar:builder.label.top", {
		count: R.sumBy(pickedTiers, (tier) => tier.maxTeams),
	});
}

function BuilderColumn(props: {
	column: number;
	isNewColumn: boolean;
	isHovered: boolean;
	height: number;
	registerDroppable: RegisterDroppable;
}) {
	const { t } = useTranslation(["calendar"]);
	let element!: HTMLDivElement;

	onSettled(() =>
		props.registerDroppable(
			`column-${props.column}`,
			{ kind: "column", column: props.column },
			element,
		),
	);

	return (
		<div
			ref={element}
			class={[
				styles.column,
				{
					[styles.newColumn]: props.isNewColumn,
					[styles.columnHovered]: props.isHovered,
				},
			]}
			style={{
				left: `${
					BOARD_PADDING +
					props.column * (CARD_WIDTH + COLUMN_GAP) -
					BOARD_PADDING / 2
				}px`,
				height: `${props.height}px`,
			}}
			data-testid={`builder-column-${props.column}`}
		>
			<div class={styles.columnHeader}>
				<span class={styles.columnTitle}>
					{props.column === 0
						? t("calendar:builder.column.starting")
						: props.isNewColumn
							? t("calendar:builder.column.new")
							: t("calendar:builder.column.followUp")}
				</span>
				<span class={styles.columnInfo}>
					{props.column === 0
						? t("calendar:builder.column.startingInfo")
						: props.isNewColumn
							? t("calendar:builder.column.newInfo")
							: t("calendar:builder.column.followUpInfo")}
				</span>
			</div>
		</div>
	);
}

/** A bracket of the board: dragged to move it to another column or place, its port dragged onto another card to connect them. */
function BracketCard(props: {
	bracketIdx: number;
	position: { x: number; y: number };
	class: JSX.ClassValue;
	isDragging: boolean;
	hasInPort: boolean;
	hasPort: boolean;
	portIsActive: boolean;
	portLabel: string;
	onPortClick: () => void;
	onPortPointerDown: (event: PointerEvent, element: HTMLElement) => void;
	onCardPointerDown: (event: PointerEvent, element: HTMLElement) => void;
	onClick: () => void;
	onHeightChange: (height: number) => void;
	registerDroppable: RegisterDroppable;
	children: JSX.Element;
}) {
	let element!: HTMLDivElement;

	onSettled(() => {
		const unregister = props.registerDroppable(
			`card-${props.bracketIdx}`,
			{ kind: "card", bracketIdx: props.bracketIdx },
			element,
		);
		const observer = new ResizeObserver(([entry]) =>
			props.onHeightChange(entry.borderBoxSize[0].blockSize),
		);
		observer.observe(element);

		return () => {
			observer.disconnect();
			unregister();
		};
	});

	return (
		<div
			ref={element}
			class={[
				styles.card,
				props.class,
				{
					[styles.cardMovable]: props.bracketIdx !== 0,
					[styles.cardDragging]: props.isDragging,
				},
			]}
			style={{ left: `${props.position.x}px`, top: `${props.position.y}px` }}
			data-testid="builder-bracket-card"
			onPointerDown={(event) => props.onCardPointerDown(event, element)}
		>
			{props.hasInPort ? (
				<span class={styles.inPort} aria-hidden="true" />
			) : null}
			<button type="button" class={styles.cardButton} onClick={props.onClick}>
				{props.children}
			</button>
			<Show when={props.hasPort}>
				<OutPort
					isActive={props.portIsActive}
					label={props.portLabel}
					onClick={props.onPortClick}
					onPointerDown={props.onPortPointerDown}
				/>
			</Show>
		</div>
	);
}

function OutPort(props: {
	isActive: boolean;
	label: string;
	onClick: () => void;
	onPointerDown: (event: PointerEvent, element: HTMLElement) => void;
}) {
	const { t } = useTranslation(["calendar"]);
	let element!: HTMLButtonElement;

	return (
		<button
			ref={element}
			type="button"
			class={[
				styles.outPort,
				{
					[styles.outPortActive]: props.isActive,
				},
			]}
			title={t("calendar:builder.portTitle")}
			aria-label={props.label}
			onClick={props.onClick}
			onPointerDown={(event) => props.onPointerDown(event, element)}
		/>
	);
}

function CardFacts(props: { texts: string[]; class: string }) {
	return (
		<span class={props.class}>
			<For each={props.texts}>
				{(text, idx) => (
					<>
						{/* non-breaking space keeps the dot at the end of a line, never the start */}
						{idx() > 0 ? " · " : null}
						<span class={styles.cardFact}>{text}</span>
					</>
				)}
			</For>
		</span>
	);
}

function builderValuesOf(
	formValues: Record<string, unknown>,
): BracketBuilder.BuilderValues {
	return {
		brackets: (formValues.brackets ?? []) as BracketFormValue[],
		progression: (formValues.progression ?? []) as ProgressionFormValue[],
	};
}

/** Scrolls the page so the element starts near the top, unless its start is already in the upper half of the viewport. */
function scrollToStartIfOutOfView(element: HTMLElement | undefined) {
	if (!element?.isConnected) return;

	const { top } = element.getBoundingClientRect();
	if (top >= 0 && top <= window.innerHeight / 2) return;

	element.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** dnd-kit's auto scroll of a scroll container the pointer is near the edge of, true when it scrolled. */
function scrollNearEdge(
	container: HTMLElement,
	pointer: Point,
	intervals: number,
) {
	const isDocument = container === document.scrollingElement;
	const rect = isDocument
		? {
				left: 0,
				top: 0,
				right: window.innerWidth,
				bottom: window.innerHeight,
				width: window.innerWidth,
				height: window.innerHeight,
			}
		: container.getBoundingClientRect();
	const thresholdX = rect.width * AUTO_SCROLL_EDGE_SHARE;
	const thresholdY = rect.height * AUTO_SCROLL_EDGE_SHARE;
	const maxScrollLeft = container.scrollWidth - container.clientWidth;
	const maxScrollTop = container.scrollHeight - container.clientHeight;
	const speed = (distanceIntoEdge: number, threshold: number) =>
		AUTO_SCROLL_ACCELERATION * (distanceIntoEdge / threshold) * intervals;

	let x = 0;
	let y = 0;
	if (pointer.x <= rect.left + thresholdX && container.scrollLeft > 0) {
		x = -speed(rect.left + thresholdX - pointer.x, thresholdX);
	} else if (
		pointer.x >= rect.right - thresholdX &&
		container.scrollLeft < maxScrollLeft
	) {
		x = speed(pointer.x - (rect.right - thresholdX), thresholdX);
	}
	if (pointer.y <= rect.top + thresholdY && container.scrollTop > 0) {
		y = -speed(rect.top + thresholdY - pointer.y, thresholdY);
	} else if (
		pointer.y >= rect.bottom - thresholdY &&
		container.scrollTop < maxScrollTop
	) {
		y = speed(pointer.y - (rect.bottom - thresholdY), thresholdY);
	}
	if (x === 0 && y === 0) return false;

	container.scrollBy(x, y);
	return true;
}

function lineKey(line: BracketBuilder.Connection) {
	return `${line.toIdx}-${line.sourceIdx}`;
}

/** Curves between columns, straight through the lanes, see `BracketBuilder.boardLayout` */
function linePath(points: Array<{ x: number; y: number }>) {
	const [start, ...rest] = points;
	const segments = rest.map((point, idx) => {
		if (idx % 2 === 1) return `L ${point.x} ${point.y}`;

		const previous = points[idx];
		const bend = Math.max(48, (point.x - previous.x) / 2);
		return `C ${previous.x + bend} ${previous.y}, ${point.x - bend} ${point.y}, ${point.x} ${point.y}`;
	});

	return `M ${start.x} ${start.y} ${segments.join(" ")}`;
}

function draftLineOf(
	drag: Extract<ActiveDrag, { kind: "connect" }>,
	positions: BracketBuilder.BoardLayout["cards"],
) {
	const startX = positions[drag.fromIdx].x + CARD_WIDTH;
	const startY = positions[drag.fromIdx].y + positions[drag.fromIdx].height / 2;

	if (drag.hoveredIdx !== null) {
		return {
			startX,
			startY,
			endX: positions[drag.hoveredIdx].x,
			endY:
				positions[drag.hoveredIdx].y + positions[drag.hoveredIdx].height / 2,
		};
	}

	return {
		startX,
		startY,
		endX: startX + drag.grabOffset.x + drag.delta.x,
		endY: startY + drag.grabOffset.y + drag.delta.y,
	};
}

/** Items indexed by bracket, moved to the brackets' new indexes */
function reindexed<T>(
	items: Array<T | undefined>,
	bracketCount: number,
	newIdxOf: (idx: number) => number,
) {
	const result: Array<T | undefined> = Array.from({ length: bracketCount });
	for (let idx = 0; idx < bracketCount; idx++) {
		result[newIdxOf(idx)] = items[idx];
	}

	return result;
}

interface TakenPlacements {
	/** Bracket the placement already goes to through another line */
	nameOf: (placement: number) => string | undefined;
	isAnyAfter: (placement: number) => boolean;
}

/** Placements other lines from the same bracket already take. */
function takenPlacements(
	lines: BracketBuilder.Connection[],
	line: BracketBuilder.Connection,
	bracketName: (bracketIdx: number) => string,
): TakenPlacements {
	const byPlacement = new Map<number, string>();
	let rest: { after: number; name: string } | null = null;

	for (const other of lines) {
		if (other.fromIdx !== line.fromIdx || other === line) continue;
		const parsed = Progression.parsePlacements(other.placements);
		if (!parsed) continue;

		const name = bracketName(other.toIdx);
		for (const placement of parsed.placements) {
			byPlacement.set(placement, name);
		}
		if (parsed.rest) {
			rest = { after: Math.max(...parsed.placements), name };
		}
	}

	return {
		nameOf: (placement) =>
			byPlacement.get(placement) ??
			(rest && placement > rest.after ? rest.name : undefined),
		isAnyAfter: (placement) =>
			rest !== null ||
			[...byPlacement.keys()].some((taken) => taken > placement),
	};
}

function cardFactText(
	fact: BracketBuilder.CardFact,
	t: TFunction<["calendar"]>,
) {
	switch (fact.type) {
		case "GROUPS":
			return t("calendar:builder.groupCount", { count: fact.count });
		case "TEAMS_PER_GROUP":
			return t("calendar:builder.fact.teamsPerGroup", { count: fact.count });
		case "AB_DIVISIONS":
			return t("calendar:builder.fact.abDivisions");
		case "ROUNDS":
			return t("calendar:builder.fact.rounds", { count: fact.count });
		case "EARLY_ADVANCE":
			return t("calendar:builder.fact.earlyAdvance", { wins: fact.wins });
		case "SKIPPED":
			return t(`calendar:builder.fact.skipped.${fact.round}`);
	}
}

function toRect(rect: DOMRect): Rect {
	return {
		left: rect.left,
		top: rect.top,
		width: rect.width,
		height: rect.height,
	};
}
