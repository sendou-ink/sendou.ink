import type { RouteProps } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import {
	type Accessor,
	children,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	For,
	flush,
	onSettled,
	Show,
	useContext,
} from "solid-js";
import { Alert } from "~/components/Alert";
import {
	announcements,
	createDndAccessibility,
	IDLE_SORTABLE_TRANSITION,
	type Point,
	SORT_TRANSITION,
	sortableAttributes,
	trackPointerDrag,
	transformToString,
} from "~/components/DragAndDrop";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import {
	ArrowRightLeft,
	GripVertical,
	MonitorPlay,
	Tv,
	WandSparkles,
} from "~/components/icons/lucide";
import { useUser } from "~/features/auth/core/user";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import type {
	StationsBoardMatch,
	StationsBoardStation,
} from "~/features/tournament-stations/core/StationsBoard";
import { useFormatStartsIn } from "~/features/tournament-stations/tournament-stations-hooks";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { arrayMove } from "~/utils/arrays";
import {
	tournamentAdminPage,
	tournamentMatchPage,
	tournamentStationsDisplayPage,
} from "~/utils/urls";
import * as mutations from "../api/tournament-admin-mutations";
import * as queries from "../api/tournament-admin-queries";
import styles from "./to.$id.admin.board.module.css";

const WAITING_LANE = "waiting";
/** The id the React page gives its `DndContext`, which dnd-kit uses as the screen reader instructions' id. */
const DND_CONTEXT_ID = "stations-board";
const KEYBOARD_OVERLAY_TRANSITION = "transform 250ms ease";
const OVERLAY_Z_INDEX = 999;
const AUTO_SCROLL_EDGE_SHARE = 0.2;
const AUTO_SCROLL_MAX_PX_PER_FRAME = 20;

type LaneId = typeof WAITING_LANE | `station-${number}`;
type Lanes = Record<LaneId, number[]>;
type DroppableId = LaneId | number;

interface Rect {
	left: number;
	top: number;
	width: number;
	height: number;
}

export default function TournamentAdminBoardPage(
	props: RouteProps<"/to/:id/admin/board">,
) {
	const { t } = useTranslation(["tournament"]);
	const data = createLiveData(queries.tournamentStationsBoard, () => [
		props.params.id,
	]);
	const tournament = useTournament();
	const user = useUser();

	useLiveQueries([queries.tournamentStationsBoard.key]);

	return (
		<div class="stack md">
			<For each={data().topics}>
				{(topic) => <TopicSubscription topic={topic} />}
			</For>
			{data().stations.length === 0 ? (
				<Alert
					action={
						tournament().isOrganizer(user()) ? (
							<LinkButton
								size="small"
								to={`${tournamentAdminPage(tournament().ctx.id)}/stations`}
							>
								{t("tournament:stations.board.addStations")}
							</LinkButton>
						) : null
					}
				>
					{t("tournament:stations.board.noStations")}
				</Alert>
			) : (
				<>
					{!tournament().hasStarted ? (
						<Alert>{t("tournament:stations.board.notStarted")}</Alert>
					) : null}
					{!data().canEdit ? (
						<Alert tiny>{t("tournament:stations.board.readOnly")}</Alert>
					) : null}
					<LinkButton
						size="small"
						variant="outlined"
						icon={<MonitorPlay />}
						to={tournamentStationsDisplayPage(tournament().ctx.id)}
						class="self-start"
						isExternal
					>
						{t("tournament:stations.board.openDisplay")}
					</LinkButton>
					<Board data={data()} />
				</>
			)}
		</div>
	);
}

function TopicSubscription(props: { topic: string }) {
	useEventsTopic(() => props.topic);

	return null;
}

interface BoardDnd {
	describedById: string;
	activeMatchId: Accessor<number | null>;
	registerSortable: (matchId: number, element: HTMLElement) => () => void;
	registerLane: (laneId: LaneId, element: HTMLElement) => () => void;
	startPointerDrag: (event: PointerEvent, matchId: number) => void;
	handleKeyDown: (event: KeyboardEvent, matchId: number) => void;
	itemStyle: (matchId: number) => JSX.CSSProperties | undefined;
}

const BoardDndContext = createContext<BoardDnd>();

interface ActiveDrag {
	matchId: number;
	origin: { lane: LaneId; index: number };
	initialRect: Rect;
	isKeyboard: boolean;
}

/** The query data the optimistic lanes were moved from: a revalidation replaces these arrays. */
interface LanesBasis {
	stations: StationsBoardStation[];
	waiting: StationsBoardMatch[];
}

function Board(props: { data: queries.TournamentStationsBoardData }) {
	const { t } = useTranslation(["tournament"]);
	const tournament = useTournament();
	// a rejected move changes nothing on the server, so no new data arrives to undo the optimistic one
	let isMoveUnsettled = false;
	const moveBoardMatch = useMutation(mutations.moveBoardMatch, {
		onResult: () => {
			// the board in the answer replaces the optimistic one, slightly after the move is over
			isMoveUnsettled = false;
		},
	});
	const state = () => (moveBoardMatch.pending() ? "submitting" : "idle");
	const accessibility = createDndAccessibility({ id: DND_CONTEXT_ID });
	const [unconfirmedMove, setUnconfirmedMove] = createSignal<{
		matchId: number;
		lane: LaneId;
		index: number;
		stationName: string;
		lanes: Lanes;
	} | null>(null);
	const [isConfirmOpen, setIsConfirmOpen] = createSignal(false);
	const [optimistic, setOptimistic] = createSignal<{
		lanes: Lanes;
		basis: LanesBasis;
	} | null>(null);
	const [activeMatchId, setActiveMatchId] = createSignal<number | null>(null);
	const [dragOrigin, setDragOrigin] = createSignal<{
		lane: LaneId;
		index: number;
	} | null>(null);
	const [dragDeltaShown, setDragDeltaShown] = createSignal<Point>({
		x: 0,
		y: 0,
	});
	const [isKeyboardDrag, setIsKeyboardDrag] = createSignal(false);
	const [overId, setOverId] = createSignal<DroppableId | null>(null);
	const [rects, setRects] = createSignal<Map<DroppableId, Rect>>(new Map());
	const [hasDragged, setHasDragged] = createSignal(false);

	const sortables = new Map<number, HTMLElement>();
	const laneElements = new Map<LaneId, HTMLElement>();
	// plain copies of the drag for the handlers, as signal reads lag their writes until the next flush
	let drag: ActiveDrag | null = null;
	let dragDelta: Point = { x: 0, y: 0 };
	let dragPointer: Point | null = null;
	let dragOverId: DroppableId | null = null;
	let stopPointerTracking: (() => void) | undefined;
	let stopKeyboardTracking: (() => void) | undefined;
	let autoScrollFrame: number | undefined;

	onSettled(() => () => {
		stopPointerTracking?.();
		stopKeyboardTracking?.();
		stopAutoScroll();
	});

	const dataBasis = (): LanesBasis => ({
		stations: props.data.stations,
		waiting: props.data.waiting,
	});

	const isBasedOnShownData = (basis: LanesBasis) =>
		basis.stations === props.data.stations &&
		basis.waiting === props.data.waiting;

	// a revalidation brings the server's board, replacing the optimistic one (but not under a drag or a move still saving)
	const lanes = createMemo(() => {
		const current = optimistic();
		if (
			current &&
			(isBasedOnShownData(current.basis) ||
				activeMatchId() !== null ||
				moveBoardMatch.pending())
		) {
			return current.lanes;
		}

		return lanesOf(props.data);
	});

	const setLanes = (next: Lanes) => {
		const current = optimistic();
		const isCurrentShown =
			current && (isBasedOnShownData(current.basis) || drag !== null);
		setOptimistic({
			lanes: next,
			basis: isCurrentShown ? current.basis : dataBasis(),
		});
	};

	/** Under a drag the optimistic board shows whatever the data, so one replaced already can't be left for it. */
	const forgetReplacedLanes = () => {
		const current = optimistic();
		if (
			!current ||
			isBasedOnShownData(current.basis) ||
			moveBoardMatch.pending()
		) {
			return;
		}

		setOptimistic(null);
		flush();
	};

	const settleMove = () => {
		if (!isMoveUnsettled || drag) return;

		isMoveUnsettled = false;
		setOptimistic(null);
	};

	createEffect(state, (current) => {
		if (current !== "idle") {
			isMoveUnsettled = true;
			return;
		}

		settleMove();
	});

	const matchesById = createMemo(
		() =>
			new Map(
				[
					...props.data.stations.flatMap((station) => station.matches),
					...props.data.waiting,
				].map((match) => [match.id, match]),
			),
	);

	const findLane = (id: DroppableId, from: Lanes = lanes()) => {
		if (typeof id === "string") return id in from ? id : null;

		return (
			(Object.keys(from) as LaneId[]).find((lane) => from[lane].includes(id)) ??
			null
		);
	};

	/** The match goes to `lane` at `index`, shown there already as `movedLanes`. */
	const moveMatch = (
		matchId: number,
		lane: LaneId,
		index: number,
		movedLanes: Lanes,
	) => {
		// a stream station is playing the match on stream: taking it off needs a confirmation
		const playingStreamStation = props.data.stations.find(
			(station) =>
				station.streamChannelName !== null &&
				stationLaneId(station.id) !== lane &&
				station.matches.some(
					(match) => match.id === matchId && match.slot === "NOW",
				),
		);
		if (playingStreamStation) {
			setUnconfirmedMove({
				matchId,
				lane,
				index,
				stationName: playingStreamStation.name,
				lanes: movedLanes,
			});
			setIsConfirmOpen(true);
			return;
		}

		// the move shows at once instead of with the answer
		flush();
		void moveBoardMatch({
			tournamentId: tournament().ctx.id,
			matchId,
			...optionalStationId(lane),
			index,
		});
	};

	const handleMoveFromMenu = (matchId: number, lane: LaneId) => {
		const current = lanes();
		const fromLane = findLane(matchId, current);
		if (!fromLane || fromLane === lane) return;

		const index = current[lane].length;
		const movedLanes = {
			...current,
			[fromLane]: current[fromLane].filter((id) => id !== matchId),
			[lane]: [...current[lane], matchId],
		};
		setLanes(movedLanes);
		moveMatch(matchId, lane, index, movedLanes);
	};

	const handleDragOver = (matchId: number, over: DroppableId | null) => {
		if (over === null) return;

		const current = lanes();
		const activeLane = findLane(matchId, current);
		const overLane = findLane(over, current);
		// reordering within a lane happens on drop
		if (!activeLane || !overLane || activeLane === overLane) return;

		const overItems = current[overLane];
		const overIndex = typeof over === "number" ? overItems.indexOf(over) : -1;

		setLanes({
			...current,
			[activeLane]: current[activeLane].filter((id) => id !== matchId),
			[overLane]: overItems.toSpliced(
				overIndex === -1 ? overItems.length : overIndex,
				0,
				matchId,
			),
		});
	};

	const handleDragEnd = (current: ActiveDrag, over: DroppableId | null) => {
		const currentLanes = lanes();
		const lane = findLane(current.matchId, currentLanes);
		if (!lane) return;

		let finalLanes = currentLanes;
		if (
			over !== null &&
			typeof over === "number" &&
			findLane(over, currentLanes) === lane
		) {
			const from = currentLanes[lane].indexOf(current.matchId);
			const to = currentLanes[lane].indexOf(over);
			if (from !== to) {
				finalLanes = {
					...currentLanes,
					[lane]: arrayMove(currentLanes[lane], from, to),
				};
			}
		}

		const index = finalLanes[lane].indexOf(current.matchId);
		const isUnchanged =
			lane === current.origin.lane &&
			(lane === WAITING_LANE || index === current.origin.index);
		if (isUnchanged) return;

		setLanes(finalLanes);
		moveMatch(current.matchId, lane, index, finalLanes);
	};

	const measure = () => {
		const measured = new Map<DroppableId, Rect>();
		for (const [id, element] of laneElements) {
			measured.set(id, layoutRect(element));
		}
		for (const [id, element] of sortables) {
			measured.set(id, layoutRect(element));
		}
		setRects(measured);

		return measured;
	};

	const collisionRect = () =>
		drag ? translate(drag.initialRect, dragDelta) : null;

	const updateOver = () => {
		const current = drag;
		const rect = collisionRect();
		if (!current || !rect) return;

		const nextOverId = closestCorners(rect, measure());
		if (nextOverId === dragOverId) return;

		dragOverId = nextOverId;
		setOverId(nextOverId);
		accessibility.announce(
			announcements.dragOver(
				String(current.matchId),
				nextOverId === null ? null : String(nextOverId),
			),
		);
		handleDragOver(current.matchId, nextOverId);
	};

	const start = (matchId: number, isKeyboard: boolean) => {
		forgetReplacedLanes();

		const node = sortables.get(matchId);
		const lane = findLane(matchId);
		if (!node || !lane) return false;

		const origin = { lane, index: lanes()[lane].indexOf(matchId) };
		drag = { matchId, origin, initialRect: layoutRect(node), isKeyboard };
		dragDelta = { x: 0, y: 0 };
		dragOverId = null;
		setActiveMatchId(matchId);
		setDragOrigin(origin);
		setDragDeltaShown(dragDelta);
		setIsKeyboardDrag(isKeyboard);
		setOverId(null);
		setHasDragged(true);
		accessibility.announce(announcements.dragStart(String(matchId)));
		updateOver();

		return true;
	};

	const move = (delta: Point, pointer: Point | null) => {
		if (!drag) return;

		dragDelta = delta;
		dragPointer = pointer;
		setDragDeltaShown(delta);
		updateOver();
	};

	const finish = (outcome: "end" | "cancel") => {
		const current = drag;
		const finalOverId = dragOverId;
		drag = null;
		dragPointer = null;
		dragOverId = null;
		stopPointerTracking = undefined;
		stopKeyboardTracking?.();
		stopKeyboardTracking = undefined;
		stopAutoScroll();
		setActiveMatchId(null);
		setDragOrigin(null);
		setOverId(null);
		setDragDeltaShown({ x: 0, y: 0 });
		if (!current) return;

		if (current.isKeyboard) restoreFocus(current.matchId);

		if (outcome === "cancel") {
			accessibility.announce(announcements.dragCancel(String(current.matchId)));
			setOptimistic(null);
			return;
		}

		accessibility.announce(
			announcements.dragEnd(
				String(current.matchId),
				finalOverId === null ? null : String(finalOverId),
			),
		);
		if (state() === "idle") settleMove();
		handleDragEnd(current, finalOverId);
	};

	const autoScroll = () => {
		autoScrollFrame = undefined;
		if (!drag || !dragPointer) return;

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
		autoScrollFrame = requestAnimationFrame(autoScroll);
	};

	const stopAutoScroll = () => {
		if (autoScrollFrame !== undefined) cancelAnimationFrame(autoScrollFrame);
		autoScrollFrame = undefined;
	};

	const startPointerDrag = (event: PointerEvent, matchId: number) => {
		if (drag) return;

		stopPointerTracking = trackPointerDrag(
			event,
			{
				onStart: (delta, point) => {
					if (!start(matchId, false)) return;
					move(delta, point);
					autoScrollFrame ??= requestAnimationFrame(autoScroll);
				},
				onMove: (delta, point) => move(delta, point),
				onEnd: () => finish("end"),
				onCancel: () => finish("cancel"),
			},
			undefined,
		);
	};

	const handleKeyDown = (event: KeyboardEvent, matchId: number) => {
		if (drag || (event.code !== "Space" && event.code !== "Enter")) return;

		event.preventDefault();
		if (!start(matchId, true)) return;

		// the dragged card may move to another lane, its handle losing focus: the keys are followed on the document
		const listeners = new AbortController();
		const timeout = setTimeout(() => {
			document.addEventListener("keydown", handleDragKeyDown, {
				signal: listeners.signal,
			});
		});
		stopKeyboardTracking = () => {
			clearTimeout(timeout);
			listeners.abort();
		};
	};

	const handleDragKeyDown = (event: KeyboardEvent) => {
		const current = drag;
		if (!current?.isKeyboard) return;

		if (
			event.code === "Space" ||
			event.code === "Enter" ||
			event.code === "Tab"
		) {
			event.preventDefault();
			finish("end");
			return;
		}
		if (event.code === "Escape") {
			event.preventDefault();
			finish("cancel");
			return;
		}

		const target = keyboardCoordinates(current, event.code);
		if (!target) return;

		event.preventDefault();
		move(
			{
				x: target.x - current.initialRect.left,
				y: target.y - current.initialRect.top,
			},
			null,
		);
	};

	/** Where dnd-kit's `sortableKeyboardCoordinates` moves the dragged card for the arrow key. */
	const keyboardCoordinates = (current: ActiveDrag, code: string) => {
		const rect = collisionRect();
		if (!rect) return null;

		const measured = measure();
		const candidates = [...measured.entries()].filter(([, candidate]) => {
			switch (code) {
				case "ArrowDown":
					return rect.top < candidate.top;
				case "ArrowUp":
					return rect.top > candidate.top;
				case "ArrowLeft":
					return rect.left > candidate.left;
				case "ArrowRight":
					return rect.left < candidate.left;
				default:
					return false;
			}
		});
		const collisions = sortedByCorners(
			rect,
			candidates.map(([id, candidateRect]) => ({ id, rect: candidateRect })),
		);
		let closest = collisions[0]?.id ?? null;
		if (closest === dragOverId && collisions.length > 1) {
			closest = collisions[1].id;
		}
		if (closest === null) return null;

		const targetRect = measured.get(closest);
		if (!targetRect) return null;

		const currentLanes = lanes();
		const activeLane = findLane(current.matchId, currentLanes);
		const isSameLane =
			typeof closest === "number" &&
			activeLane !== null &&
			findLane(closest, currentLanes) === activeLane;
		const isAfterActive =
			isSameLane &&
			activeLane !== null &&
			currentLanes[activeLane].indexOf(closest as number) >
				currentLanes[activeLane].indexOf(current.matchId);
		const offset = isSameLane
			? {
					x: isAfterActive ? rect.width - targetRect.width : 0,
					y: isAfterActive ? rect.height - targetRect.height : 0,
				}
			: { x: 0, y: 0 };

		return offset.x && offset.y
			? { x: targetRect.left, y: targetRect.top }
			: { x: targetRect.left - offset.x, y: targetRect.top - offset.y };
	};

	/** Where every card of the dragged card's lane is displaced, as dnd-kit's `verticalListSortingStrategy` places them. */
	const transforms = createMemo(() => {
		const active = activeMatchId();
		const over = overId();
		const result = new Map<number, Point>();
		if (active === null || over === null || typeof over !== "number") {
			return result;
		}

		const currentLanes = lanes();
		const lane = findLane(active, currentLanes);
		if (!lane || findLane(over, currentLanes) !== lane) return result;

		const ids = currentLanes[lane];
		const measured = rects();
		const itemRects = ids.map((id) => measured.get(id));
		const activeIndex = ids.indexOf(active);
		const overIndex = ids.indexOf(over);
		const activeRect = itemRects[activeIndex];
		const overRect = itemRects[overIndex];
		if (!activeRect || !overRect) return result;

		for (const [index, id] of ids.entries()) {
			if (index === activeIndex) {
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

			const gap = itemGap(itemRects, index, activeIndex);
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

	const itemStyle = (matchId: number): JSX.CSSProperties | undefined => {
		const transform = transformToString(transforms().get(matchId) ?? null);
		const transition =
			activeMatchId() !== null
				? SORT_TRANSITION
				: hasDragged()
					? IDLE_SORTABLE_TRANSITION
					: undefined;
		if (!transform && !transition) return undefined;

		return { transform, transition };
	};

	const laneOptions = () =>
		props.data.stations.map((station) => ({
			id: stationLaneId(station.id),
			name: station.name,
		}));

	const laneMatches = (laneId: LaneId) =>
		(lanes()[laneId] ?? []).flatMap((matchId) => {
			const match = matchesById().get(matchId);
			return match ? [match] : [];
		});

	const activeMatch = () => {
		const matchId = activeMatchId();
		return matchId !== null ? matchesById().get(matchId) : undefined;
	};

	const overlayStyle = (): JSX.CSSProperties | undefined => {
		const current = drag;
		if (!current) return undefined;

		const delta = dragDeltaShown();
		return {
			position: "fixed",
			width: `${current.initialRect.width}px`,
			height: `${current.initialRect.height}px`,
			top: `${current.initialRect.top}px`,
			left: `${current.initialRect.left}px`,
			transform: `translate3d(${delta.x}px, ${delta.y}px, 0) scaleX(1) scaleY(1)`,
			"transform-origin": "0 0",
			"touch-action": "none",
			transition: isKeyboardDrag() ? KEYBOARD_OVERLAY_TRANSITION : undefined,
			"z-index": OVERLAY_Z_INDEX,
		};
	};

	const dnd: BoardDnd = {
		describedById: accessibility.describedById,
		activeMatchId,
		registerSortable: (matchId, element) => {
			sortables.set(matchId, element);

			return () => {
				if (sortables.get(matchId) === element) sortables.delete(matchId);
			};
		},
		registerLane: (laneId, element) => {
			laneElements.set(laneId, element);

			return () => {
				if (laneElements.get(laneId) === element) laneElements.delete(laneId);
			};
		},
		startPointerDrag,
		handleKeyDown,
		itemStyle,
	};

	return (
		<BoardDndContext value={dnd}>
			<div class={styles.board}>
				<Lane
					laneId={WAITING_LANE}
					station={null}
					matches={laneMatches(WAITING_LANE)}
					canEdit={props.data.canEdit}
					moveOptions={laneOptions()}
					onMove={handleMoveFromMenu}
				/>
				<For each={props.data.stations} keyed={(station) => station.id}>
					{(station) => (
						<Lane
							laneId={stationLaneId(station().id)}
							station={station()}
							matches={laneMatches(stationLaneId(station().id))}
							canEdit={props.data.canEdit}
							moveOptions={laneOptions().filter(
								(option) => option.id !== stationLaneId(station().id),
							)}
							onMove={handleMoveFromMenu}
						/>
					)}
				</For>
			</div>
			<Show when={activeMatch()}>
				{(match) => (
					<div style={overlayStyle()}>
						<MatchCardContent
							match={match()}
							showSlot={dragOrigin()?.lane !== WAITING_LANE}
							dragHandle={
								<span
									class={[styles.dragHandle, styles.dragHandleGrabbed]}
									aria-hidden="true"
								>
									<GripVertical />
								</span>
							}
							menu={
								<SendouButton
									size="miniscule"
									variant="minimal"
									icon={<ArrowRightLeft />}
									aria-hidden="true"
									tabindex={-1}
								/>
							}
						/>
					</div>
				)}
			</Show>
			<FormWithConfirm
				dialogHeading={t("tournament:stations.board.takeOffStream.heading", {
					station: unconfirmedMove()?.stationName,
				})}
				description={t("tournament:stations.board.takeOffStream.description", {
					station: unconfirmedMove()?.stationName,
				})}
				submitButtonText={t("tournament:stations.board.takeOffStream.submit")}
				isOpen={isConfirmOpen()}
				onOpenChange={(isOpen) => {
					// confirming has closed it already, only cancelling puts the match back
					if (isOpen || !isConfirmOpen()) return;

					setIsConfirmOpen(false);
					setOptimistic(null);
				}}
				onConfirm={() => {
					const pendingMove = unconfirmedMove();
					if (!pendingMove) return;

					setIsConfirmOpen(false);
					setLanes(pendingMove.lanes);
					flush();
					void moveBoardMatch({
						tournamentId: tournament().ctx.id,
						matchId: pendingMove.matchId,
						...optionalStationId(pendingMove.lane),
						index: pendingMove.index,
						isConfirmed: true,
					});
				}}
			/>
			<accessibility.Markup />
		</BoardDndContext>
	);
}

function Lane(props: {
	laneId: LaneId;
	/** `null` for the Waiting lane. */
	station: StationsBoardStation | null;
	matches: StationsBoardMatch[];
	canEdit: boolean;
	moveOptions: Array<{ id: LaneId; name: string }>;
	onMove: (matchId: number, lane: LaneId) => void;
}) {
	const { t } = useTranslation(["tournament"]);
	const dnd = useContext(BoardDndContext);
	let list!: HTMLOListElement;

	onSettled(() => {
		if (!props.canEdit) return;

		return dnd.registerLane(props.laneId, list);
	});

	const options = () =>
		props.station
			? [
					{
						id: WAITING_LANE as LaneId,
						name: t("tournament:stations.board.waiting"),
					},
					...props.moveOptions,
				]
			: props.moveOptions;

	return (
		<section
			class={[styles.lane, { [styles.waitingLane]: !props.station }]}
			data-testid={`board-lane-${props.laneId}`}
		>
			<header class={styles.laneHeader}>
				<h2 class={styles.laneName}>
					{props.station?.streamChannelName ? (
						<Tv
							class={styles.streamIcon}
							aria-label={t("tournament:stations.board.stream")}
						/>
					) : null}
					{props.station
						? props.station.name
						: t("tournament:stations.board.waiting")}
				</h2>
				{props.station?.locationNote ? (
					<div class={styles.laneNote}>{props.station.locationNote}</div>
				) : null}
				{props.station?.streamChannelName ? (
					<div class={styles.laneNote}>
						{t("tournament:stations.board.streamQueueOf", {
							channel: props.station.streamChannelName,
						})}
					</div>
				) : null}
				{!props.station ? (
					<div class={styles.laneNote}>
						{t("tournament:stations.board.waiting.explanation")}
					</div>
				) : null}
			</header>
			<ol ref={list} class={styles.matches}>
				<For each={props.matches} keyed={(match) => match.id}>
					{(match) => (
						<SortableMatchCard
							match={match()}
							showSlot={props.station !== null}
							canEdit={props.canEdit}
							moveOptions={options()}
							onMove={props.onMove}
						/>
					)}
				</For>
				{props.matches.length === 0 ? (
					<li class={styles.emptyLane}>
						{t("tournament:stations.board.empty")}
					</li>
				) : null}
			</ol>
		</section>
	);
}

function SortableMatchCard(props: {
	match: StationsBoardMatch;
	showSlot: boolean;
	canEdit: boolean;
	moveOptions: Array<{ id: LaneId; name: string }>;
	onMove: (matchId: number, lane: LaneId) => void;
}) {
	const { t } = useTranslation(["tournament"]);
	const dnd = useContext(BoardDndContext);
	const isDragging = () => dnd.activeMatchId() === props.match.id;
	let node!: HTMLLIElement;

	onSettled(() => dnd.registerSortable(props.match.id, node));

	return (
		<li
			ref={node}
			class={{ [styles.dragging]: isDragging() }}
			style={dnd.itemStyle(props.match.id)}
			data-testid={`board-match-${props.match.id}`}
			{...sortableAttributes(dnd.describedById, isDragging)}
			aria-disabled={props.canEdit ? "false" : "true"}
		>
			<MatchCardContent
				match={props.match}
				showSlot={props.showSlot}
				dragHandle={
					props.canEdit ? (
						<button
							type="button"
							class={styles.dragHandle}
							aria-label={t("tournament:stations.board.drag")}
							data-testid={`board-match-${props.match.id}-handle`}
							onPointerDown={(event) =>
								dnd.startPointerDrag(event, props.match.id)
							}
							onKeyDown={(event) => dnd.handleKeyDown(event, props.match.id)}
						>
							<GripVertical />
						</button>
					) : null
				}
				menu={
					props.canEdit && props.moveOptions.length > 0 ? (
						<SendouMenu
							opensLeft
							trigger={
								<SendouButton
									size="miniscule"
									variant="minimal"
									icon={<ArrowRightLeft />}
									aria-label={t("tournament:stations.board.moveTo")}
									testId={`board-match-${props.match.id}-move`}
								/>
							}
						>
							<For each={props.moveOptions} keyed={(option) => option.id}>
								{(option) => (
									<SendouMenuItem
										onAction={() => props.onMove(props.match.id, option().id)}
										data-testid={`board-move-to-${option().id}`}
									>
										{option().name}
									</SendouMenuItem>
								)}
							</For>
						</SendouMenu>
					) : null
				}
			/>
		</li>
	);
}

function MatchCardContent(props: {
	match: StationsBoardMatch;
	showSlot: boolean;
	dragHandle?: JSX.Element;
	menu?: JSX.Element;
}) {
	const { t } = useTranslation(["tournament", "common"]);
	const tournament = useTournament();
	const formatStartsIn = useFormatStartsIn();
	const dragHandle = children(() => props.dragHandle);
	const menu = children(() => props.menu);

	const slot = () => (props.showSlot ? props.match.slot : null);
	const hasScore = () => props.match.score[0] > 0 || props.match.score[1] > 0;

	return (
		<div
			class={[styles.card, { [styles.cardPending]: !props.match.isPlayable }]}
		>
			{dragHandle()}
			<div class={styles.cardBody}>
				<div class={styles.cardMeta}>
					{props.match.isHeld && !props.showSlot ? (
						<span
							class={styles.slot}
							title={t("tournament:stations.board.held.explanation")}
						>
							{t("tournament:stations.board.held")}
						</span>
					) : null}
					{slot() ? (
						<span class={[styles.slot, { [styles.slotNow]: slot() === "NOW" }]}>
							{slot() === "NOW"
								? t("tournament:stations.board.now")
								: t("tournament:stations.board.next")}
						</span>
					) : null}
					{props.match.isOnStream ? (
						<Tv
							class={styles.onStreamIcon}
							role="img"
							aria-label={t("tournament:streamQueue.onStream")}
							data-testid="board-match-on-stream"
						>
							<title>{t("tournament:streamQueue.onStream")}</title>
						</Tv>
					) : null}
					{props.match.isAutoAssigned ? <AutoAssignedPopover /> : null}
					<a
						href={tournamentMatchPage({
							tournamentId: tournament().ctx.id,
							matchId: props.match.id,
						})}
						class={styles.roundName}
					>
						{[props.match.bracketName, props.match.roundName]
							.filter(Boolean)
							.join(" · ")}
					</a>
					{props.match.startsIn && props.match.startsIn.max > 0 ? (
						<span class={styles.eta} title={t("common:startsIn.explanation")}>
							{formatStartsIn(props.match.startsIn)}
						</span>
					) : null}
				</div>
				<div class={styles.teams}>
					<For each={props.match.teams} keyed={false}>
						{(team, idx) => (
							<div class={styles.team}>
								<span class={styles.teamName}>
									{team()?.name ?? t("tournament:match.tbd")}
								</span>
								{hasScore() ? (
									<span class={styles.score}>{props.match.score[idx]}</span>
								) : null}
							</div>
						)}
					</For>
				</div>
			</div>
			{menu()}
		</div>
	);
}

function AutoAssignedPopover() {
	const { t } = useTranslation(["tournament"]);

	return (
		<SendouPopover
			trigger={
				<SendouButton
					size="miniscule"
					variant="minimal"
					icon={<WandSparkles />}
					class={styles.autoAssigned}
					aria-label={t("tournament:stations.board.autoAssigned")}
				/>
			}
		>
			<div class="text-sm">
				{t("tournament:stations.board.autoAssigned.explanation")}
			</div>
		</SendouPopover>
	);
}

function restoreFocus(matchId: number) {
	requestAnimationFrame(() => {
		document
			.querySelector<HTMLElement>(
				`[data-testid="board-match-${matchId}-handle"]`,
			)
			?.focus();
	});
}

function lanesOf(data: {
	stations: StationsBoardStation[];
	waiting: StationsBoardMatch[];
}): Lanes {
	const lanes: Lanes = {
		[WAITING_LANE]: data.waiting.map((match) => match.id),
	};
	for (const station of data.stations) {
		lanes[stationLaneId(station.id)] = station.matches.map((match) => match.id);
	}

	return lanes;
}

function stationLaneId(stationId: number): LaneId {
	return `station-${stationId}`;
}

function stationIdOfLane(lane: LaneId) {
	if (lane === WAITING_LANE) return undefined;

	return Number(lane.replace("station-", ""));
}

/** A move's station, left out for the Waiting lane: a server function's argument can't hold `undefined`. */
function optionalStationId(lane: LaneId) {
	const stationId = stationIdOfLane(lane);

	return stationId === undefined ? {} : { stationId };
}

/** The element's rect without the transform it is displaced by while sorting, as dnd-kit measures droppables. */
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

function translate(rect: Rect, by: Point): Rect {
	return { ...rect, left: rect.left + by.x, top: rect.top + by.y };
}

function corners(rect: Rect): Point[] {
	return [
		{ x: rect.left, y: rect.top },
		{ x: rect.left + rect.width, y: rect.top },
		{ x: rect.left, y: rect.top + rect.height },
		{ x: rect.left + rect.width, y: rect.top + rect.height },
	];
}

/** dnd-kit's `closestCorners`: the candidates by the average distance between their corners and the rect's. */
function sortedByCorners(
	rect: Rect,
	candidates: Array<{ id: DroppableId; rect: Rect }>,
) {
	const rectCorners = corners(rect);

	return candidates
		.map((candidate) => {
			const candidateCorners = corners(candidate.rect);
			const total = rectCorners.reduce(
				(sum, corner, i) =>
					sum +
					Math.hypot(
						corner.x - candidateCorners[i].x,
						corner.y - candidateCorners[i].y,
					),
				0,
			);

			return { id: candidate.id, distance: total / 4 };
		})
		.sort((a, b) => a.distance - b.distance);
}

function closestCorners(rect: Rect, measured: Map<DroppableId, Rect>) {
	return (
		sortedByCorners(
			rect,
			[...measured.entries()].map(([id, candidateRect]) => ({
				id,
				rect: candidateRect,
			})),
		)[0]?.id ?? null
	);
}

function itemGap(
	rects: Array<Rect | undefined>,
	index: number,
	activeIndex: number,
) {
	const current = rects[index];
	const previous = rects[index - 1];
	const next = rects[index + 1];
	if (!current) return 0;

	const gapBefore = previous
		? current.top - (previous.top + previous.height)
		: null;
	const gapAfter = next ? next.top - (current.top + current.height) : null;

	return (
		(activeIndex < index ? (gapBefore ?? gapAfter) : (gapAfter ?? gapBefore)) ??
		0
	);
}
