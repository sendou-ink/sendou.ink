import * as R from "remeda";
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouAnchoredPopover } from "~/components/elements/Popover";
import { Input } from "~/components/Input";
import { Flag, Plus, SquarePen, Trash } from "~/components/icons/lucide";
import { Label } from "~/components/Label";
import { TimeRangeFormField } from "~/form/fields/TimeRangeFormField";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { isDeepEqual } from "~/utils/deep-equal";
import { AVAILABILITY } from "../availability-constants";
import type {
	AvailabilityEditorDay,
	AvailabilityEditorWeek,
	DayTimeRange,
	EditorCommitment,
} from "../availability-types";
import * as DayTrack from "../core/DayTrack";
import {
	ClockAxis,
	TrackCommitment,
	TrackTicks,
	useClockWindow,
} from "./ScheduleTracks";
import trackStyles from "./ScheduleTracks.module.css";
import styles from "./WeekAvailabilityEditor.module.css";

const MOVE_THRESHOLD_PX = 4;

type Gesture =
	| {
			type: "paint";
			dayIndex: number;
			anchor: number;
			startClientX: number;
			/** A finger or pen jitters on a tap, so their paint starts only once it traveled sideways. */
			needsTravel: boolean;
			range: DayTimeRange | null;
	  }
	| {
			type: "move";
			dayIndex: number;
			original: DayTimeRange;
			range: DayTimeRange;
			startClientX: number;
			moved: boolean;
	  }
	| {
			type: "resize";
			dayIndex: number;
			original: DayTimeRange;
			edge: "start" | "end";
			range: DayTimeRange;
	  }
	| {
			type: "fill";
			dayIndex: number;
			range: DayTimeRange;
			targetDayIndex: number;
	  };

interface DraftRange {
	id: number;
	start: string;
	end: string;
}

interface DayDraft {
	ranges: Array<DraftRange>;
	note: string;
}

type TargetedPointerEvent<T extends HTMLElement> = PointerEvent & {
	currentTarget: T;
};

/**
 * One week of the user's own availability: on wide containers a track per day where ranges are
 * painted, moved, resized and drag-filled; on narrow ones a stacked per-day list. Both share the
 * popover with exact time inputs and the day note, also the keyboard path. Commitments are locked
 * blocks: gestures may cross them, but a new range cannot start on one.
 */
export function WeekAvailabilityEditor(props: {
	value: AvailabilityEditorWeek;
	onChange: (value: AvailabilityEditorWeek) => void;
	commitments?: Array<EditorCommitment>;
	/** Named friends and teams the week is kept from, called out under the tracks. */
	notSharedWith?: Array<string>;
	/** Reports edits typed in the day popover but not yet committed into `value`, which an unsaved changes guard would otherwise miss. */
	onPendingDraftChange?: (hasPendingDraft: boolean) => void;
}) {
	const { t, i18n } = useTranslation(["schedule", "common"]);
	const { formatter: dayFormatter } = useDateTimeFormat(
		{
			weekday: "short",
			day: "numeric",
		},
		{ wallClock: true },
	);
	const { formatter: timeFormatter } = useDateTimeFormat(
		{
			hour: "numeric",
			minute: "2-digit",
		},
		{ wallClock: true },
	);

	const commitments = () => props.commitments ?? [];
	const notSharedWith = () => props.notSharedWith ?? [];

	const clockWindow = useClockWindow({
		expandTo: () => [
			...props.value.flatMap((day) => day.ranges),
			...commitments().map((commitment) => commitment.range),
		],
	});
	const { trackStart, trackEnd, pct, barStyle } = clockWindow;
	const gestureWindow = () => ({
		trackStart: Math.min(
			trackStart(),
			AVAILABILITY.TRACK_EARLIER_START_MINUTES,
		),
		trackEnd: Math.max(trackEnd(), AVAILABILITY.TRACK_LATER_END_MINUTES),
	});
	const [gesture, setGesture] = createSignal<Gesture | null>(null);
	// signal reads lag writes until the next flush, handlers read the latest gesture from here
	let currentGesture: Gesture | null = null;
	const [openDayDate, setOpenDayDate] = createSignal<string | null>(null);
	// the day as the popover opened, so its draft is not reset by the edits it commits
	const [openDaySeed, setOpenDaySeed] =
		createSignal<AvailabilityEditorDay | null>(null);
	const [openDayAddRow, setOpenDayAddRow] = createSignal(false);
	let popoverAnchor: HTMLElement | null = null;
	let dayDraft: DayDraft | null = null;
	const trackElements: Array<HTMLDivElement | undefined> = [];
	let pressPoint: { x: number; y: number } | null = null;

	const wallsOf = (date: string) =>
		commitments()
			.filter((commitment) => commitment.date === date)
			.map((commitment) => commitment.range);

	const dateAt = (date: string, minutes: number) => {
		const [year, month, day] = date.split("-").map(Number);

		return new Date(year, month - 1, day, 0, minutes);
	};

	const dayLabelText = (day: AvailabilityEditorDay) =>
		dayFormatter().format(dateAt(day.date, 12 * 60));

	const rangeText = (date: string, range: DayTimeRange) =>
		`${timeFormatter().format(dateAt(date, range.start))} – ${timeFormatter().format(dateAt(date, range.end))}`;

	const minutesAt = (dayIndex: number, clientX: number) => {
		const track = trackElements[dayIndex];
		if (!track) return trackStart();

		const rect = track.getBoundingClientRect();
		const fraction = (clientX - rect.left) / rect.width;

		return R.clamp(trackStart() + fraction * (trackEnd() - trackStart()), {
			min: gestureWindow().trackStart,
			max: gestureWindow().trackEnd,
		});
	};

	const pxToMinutes = (dayIndex: number, px: number) => {
		const track = trackElements[dayIndex];
		if (!track) return 0;

		return (
			(px / track.getBoundingClientRect().width) * (trackEnd() - trackStart())
		);
	};

	const dayIndexAt = (clientY: number) => {
		let closest = 0;
		let closestDistance = Number.POSITIVE_INFINITY;

		for (const [index, track] of trackElements.entries()) {
			if (!track) continue;

			const rect = track.getBoundingClientRect();
			const center = rect.top + rect.height / 2;
			const distance = Math.abs(clientY - center);

			if (distance < closestDistance) {
				closest = index;
				closestDistance = distance;
			}
		}

		return closest;
	};

	const applyGesture = (next: Gesture | null) => {
		currentGesture = next;
		setGesture(next);
	};

	const replaceDayRanges = (dayIndex: number, ranges: Array<DayTimeRange>) => {
		props.onChange(
			props.value.map((day, index) =>
				index === dayIndex ? { ...day, ranges } : day,
			),
		);
	};

	const handleTrackPointerDown =
		(dayIndex: number) => (event: TargetedPointerEvent<HTMLDivElement>) => {
			if (event.button !== 0) return;
			if (event.target !== event.currentTarget) return;
			if (currentGesture) return;

			event.currentTarget.setPointerCapture(event.pointerId);
			applyGesture({
				type: "paint",
				dayIndex,
				anchor: minutesAt(dayIndex, event.clientX),
				startClientX: event.clientX,
				needsTravel: event.pointerType !== "mouse",
				range: null,
			});
		};

	const handleBarPointerDown =
		(dayIndex: number, range: DayTimeRange) =>
		(event: TargetedPointerEvent<HTMLButtonElement>) => {
			if (event.button !== 0) return;
			if (currentGesture) return;

			event.stopPropagation();
			event.currentTarget.setPointerCapture(event.pointerId);
			pressPoint = { x: event.clientX, y: event.clientY };
			applyGesture({
				type: "move",
				dayIndex,
				original: range,
				range,
				startClientX: event.clientX,
				moved: false,
			});
		};

	const handleResizePointerDown =
		(dayIndex: number, range: DayTimeRange, edge: "start" | "end") =>
		(event: TargetedPointerEvent<HTMLSpanElement>) => {
			if (event.button !== 0) return;
			if (currentGesture) return;

			event.stopPropagation();
			event.currentTarget.setPointerCapture(event.pointerId);
			pressPoint = { x: event.clientX, y: event.clientY };
			applyGesture({ type: "resize", dayIndex, original: range, edge, range });
		};

	const handleFillPointerDown =
		(dayIndex: number, range: DayTimeRange) =>
		(event: TargetedPointerEvent<HTMLSpanElement>) => {
			if (event.button !== 0) return;
			if (currentGesture) return;

			event.stopPropagation();
			event.currentTarget.setPointerCapture(event.pointerId);
			pressPoint = { x: event.clientX, y: event.clientY };
			applyGesture({ type: "fill", dayIndex, range, targetDayIndex: dayIndex });
		};

	const handleGestureMove = (event: PointerEvent) => {
		const current = currentGesture;
		if (!current) return;

		switch (current.type) {
			case "paint": {
				if (
					current.needsTravel &&
					!current.range &&
					Math.abs(event.clientX - current.startClientX) <= MOVE_THRESHOLD_PX
				) {
					return;
				}

				applyGesture({
					...current,
					range: DayTrack.paintedRange({
						anchor: current.anchor,
						cursor: minutesAt(current.dayIndex, event.clientX),
						walls: wallsOf(props.value[current.dayIndex].date),
						...gestureWindow(),
					}),
				});
				break;
			}
			case "move": {
				const moved =
					current.moved ||
					Math.abs(event.clientX - current.startClientX) > MOVE_THRESHOLD_PX;
				if (!moved) return;

				applyGesture({
					...current,
					moved,
					range: DayTrack.movedRange({
						range: current.original,
						delta: pxToMinutes(
							current.dayIndex,
							event.clientX - current.startClientX,
						),
						...gestureWindow(),
					}),
				});
				break;
			}
			case "resize": {
				applyGesture({
					...current,
					range: DayTrack.resizedRange({
						range: current.original,
						edge: current.edge,
						cursor: minutesAt(current.dayIndex, event.clientX),
						...gestureWindow(),
					}),
				});
				break;
			}
			case "fill": {
				applyGesture({ ...current, targetDayIndex: dayIndexAt(event.clientY) });
				break;
			}
		}
	};

	const handleGestureEnd = () => {
		const current = currentGesture;
		if (!current) return;

		if (current.type === "paint" && current.range) {
			const painted = current.range;
			replaceDayRanges(
				current.dayIndex,
				DayTrack.mergedDayRanges([
					...props.value[current.dayIndex].ranges,
					painted,
				]),
			);
		} else if (
			(current.type === "move" && current.moved) ||
			current.type === "resize"
		) {
			replaceDayRanges(
				current.dayIndex,
				DayTrack.mergedDayRanges([
					...props.value[current.dayIndex].ranges.filter(
						(range) => !sameRange(range, current.original),
					),
					current.range,
				]),
			);
		} else if (current.type === "fill") {
			props.onChange(
				props.value.map((day, index) => {
					if (
						index === current.dayIndex ||
						!isBetween(index, current.dayIndex, current.targetDayIndex)
					) {
						return day;
					}

					return {
						...day,
						ranges: DayTrack.mergedDayRanges([...day.ranges, current.range]),
					};
				}),
			);
		}

		applyGesture(null);
	};

	const handleGestureCancel = () => applyGesture(null);

	const openDayEditor = (date: string, anchor: HTMLElement, addRow = false) => {
		popoverAnchor = anchor;
		dayDraft = null;
		props.onPendingDraftChange?.(false);
		setOpenDaySeed(props.value.find((day) => day.date === date) ?? null);
		setOpenDayDate(date);
		setOpenDayAddRow(addRow);
	};

	const dayFromDraft = (day: AvailabilityEditorDay, draft: DayDraft) => ({
		...day,
		ranges: DayTrack.mergedDayRanges(
			draft.ranges
				.filter((range) => range.start && range.end)
				.map((range) => DayTrack.dayRangeFromTimes(range.start, range.end)),
		),
		note: draft.note.trim(),
	});

	const applyDayDraft = (date: string, draft: DayDraft) => {
		props.onChange(
			props.value.map((day) =>
				day.date === date ? dayFromDraft(day, draft) : day,
			),
		);
		props.onPendingDraftChange?.(false);
	};

	const closeDayEditor = () => {
		const draft = dayDraft;
		const date = openDayDate();

		if (draft && date) {
			applyDayDraft(date, draft);
		}

		dayDraft = null;
		props.onPendingDraftChange?.(false);
		setOpenDayDate(null);
	};

	// deleting commits right away so the bar disappears as pressed; with no ranges left the popover closes too
	const handleRangeDelete = (draft: DayDraft) => {
		const date = openDayDate();
		if (!date) return;

		applyDayDraft(date, draft);

		if (draft.ranges.every((range) => !range.start || !range.end)) {
			dayDraft = null;
			setOpenDayDate(null);
		} else {
			dayDraft = draft;
		}
	};

	const handleBarClick = (
		date: string,
		event: MouseEvent & { currentTarget: HTMLElement },
	) => {
		const pressedAt = pressPoint;
		pressPoint = null;

		if (
			pressedAt &&
			event.detail > 0 &&
			Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) >
				MOVE_THRESHOLD_PX
		) {
			return;
		}

		openDayEditor(date, event.currentTarget);
	};

	const openDay = () => props.value.find((day) => day.date === openDayDate());

	const dayCommitmentsOf = (date: string) =>
		commitments().filter((commitment) => commitment.date === date);

	return (
		<div class={trackStyles.container}>
			<div class={styles.editor}>
				<div class={trackStyles.tracks}>
					<ClockAxis
						clockWindow={clockWindow}
						dayStartsAt={dateAt(props.value[0].date, 0)}
						wallClock
					/>
					<For each={props.value} keyed={false}>
						{(day, dayIndex) => {
							const dayGesture = () => {
								const current = gesture();
								return current &&
									current.type !== "fill" &&
									current.dayIndex === dayIndex
									? current
									: null;
							};
							// a plain click on a bar starts a move gesture too; the live time label belongs only to an actual drag
							const liveRange = () => {
								const current = dayGesture();
								return current?.type === "move" && !current.moved
									? null
									: (current?.range ?? null);
							};
							const fillPreview = () => {
								const current = gesture();
								return current?.type === "fill" &&
									current.dayIndex !== dayIndex &&
									isBetween(dayIndex, current.dayIndex, current.targetDayIndex)
									? [current.range]
									: [];
							};
							const paintPreview = () => {
								const current = gesture();
								return current?.type === "paint" &&
									current.dayIndex === dayIndex
									? current.range
									: null;
							};

							return (
								<>
									<div class={trackStyles.dayLabel}>
										{dayLabelText(day())}
										{day().note ? (
											<Flag
												class={trackStyles.noteFlag}
												size={12}
												aria-hidden="true"
											/>
										) : null}
									</div>
									<div
										ref={(element) => {
											trackElements[dayIndex] = element;
										}}
										class={[trackStyles.track, styles.paintable]}
										data-testid={`availability-track-${dayIndex}`}
										onPointerDown={handleTrackPointerDown(dayIndex)}
										onPointerMove={handleGestureMove}
										onPointerUp={handleGestureEnd}
										onPointerCancel={handleGestureCancel}
									>
										<TrackTicks clockWindow={clockWindow} />
										<For each={dayCommitmentsOf(day().date)} keyed={false}>
											{(commitment) => (
												<TrackCommitment
													clockWindow={clockWindow}
													range={commitment().range}
													name={commitment().name}
												/>
											)}
										</For>
										<For
											each={day().ranges}
											keyed={(range) => `${range.start}-${range.end}`}
										>
											{(range) => {
												const shown = createMemo(() => {
													const current = dayGesture();
													const isDragged =
														(current?.type === "move" ||
															current?.type === "resize") &&
														sameRange(range(), current.original);
													return isDragged && current ? current.range : range();
												});

												return (
													<button
														type="button"
														class={styles.bar}
														style={barStyle(shown())}
														data-testid="availability-bar"
														aria-label={`${t("schedule:editor.editDay", {
															day: dayLabelText(day()),
														})} (${rangeText(day().date, range())})`}
														title={rangeText(day().date, shown())}
														onPointerDown={(event) =>
															handleBarPointerDown(dayIndex, range())(event)
														}
														onClick={(event) =>
															handleBarClick(day().date, event)
														}
													>
														<span class={styles.barTimes}>
															{rangeText(day().date, shown())}
														</span>
														<span class={styles.barTimesShort}>
															{timeFormatter().format(
																dateAt(day().date, shown().start),
															)}
														</span>
														<span
															class={[styles.handle, styles.handleStart]}
															onPointerDown={(event) =>
																handleResizePointerDown(
																	dayIndex,
																	range(),
																	"start",
																)(event)
															}
														/>
														<span
															class={[styles.handle, styles.handleEnd]}
															onPointerDown={(event) =>
																handleResizePointerDown(
																	dayIndex,
																	range(),
																	"end",
																)(event)
															}
														/>
														<span
															class={styles.fillHandle}
															onPointerDown={(event) =>
																handleFillPointerDown(dayIndex, range())(event)
															}
														/>
													</button>
												);
											}}
										</For>
										<Show when={paintPreview()}>
											{(range) => (
												<div
													class={[styles.bar, styles.barPreview]}
													style={barStyle(range())}
												/>
											)}
										</Show>
										<For
											each={fillPreview()}
											keyed={(piece) => `${piece.start}-${piece.end}`}
										>
											{(piece) => (
												<div
													class={[styles.bar, styles.barPreview]}
													style={barStyle(piece())}
												/>
											)}
										</For>
										<Show when={liveRange()}>
											{(range) => (
												<span
													class={styles.liveLabel}
													style={{ left: `${pct(range().start)}%` }}
												>
													{rangeText(day().date, range())}
												</span>
											)}
										</Show>
									</div>
									<button
										type="button"
										class={styles.editButton}
										data-testid={`availability-day-edit-${dayIndex}`}
										aria-label={t("schedule:editor.editDay", {
											day: dayLabelText(day()),
										})}
										onClick={(event) =>
											openDayEditor(day().date, event.currentTarget)
										}
									>
										<SquarePen size={14} aria-hidden="true" />
									</button>
								</>
							);
						}}
					</For>
				</div>
				<div class={trackStyles.list}>
					<For each={props.value} keyed={false}>
						{(day) => (
							<div class={trackStyles.listDay}>
								<div class={trackStyles.listDayHeader}>
									{dayLabelText(day())}
								</div>
								<div class={trackStyles.listDayBody}>
									<For
										each={day().ranges}
										keyed={(range) => `${range.start}-${range.end}`}
									>
										{(range) => (
											<button
												type="button"
												class={trackStyles.timeChip}
												onClick={(event) =>
													openDayEditor(day().date, event.currentTarget)
												}
											>
												{rangeText(day().date, range())}
											</button>
										)}
									</For>
									<For each={dayCommitmentsOf(day().date)} keyed={false}>
										{(commitment) => (
											<span class={trackStyles.commitmentChip}>
												{commitment().name} ·{" "}
												{rangeText(day().date, commitment().range)}
											</span>
										)}
									</For>
									<button
										type="button"
										class={styles.addChip}
										onClick={(event) =>
											openDayEditor(day().date, event.currentTarget, true)
										}
									>
										<Plus size={14} aria-hidden="true" />
										{t("schedule:editor.addTime")}
									</button>
								</div>
								{day().note ? (
									<div class={styles.listNote}>
										<Flag
											size={12}
											aria-hidden="true"
											class={trackStyles.noteFlag}
										/>
										{day().note}
									</div>
								) : null}
							</div>
						)}
					</For>
				</div>
				<p class={styles.footer}>
					{t("schedule:editor.timesInYourTimezone")}
					{notSharedWith().length > 0 ? (
						<span
							class={styles.notSharedWith}
							data-testid="schedule-not-shared-with"
						>
							{" · "}
							{t("schedule:editor.notSharedWith", {
								audiences: new Intl.ListFormat(i18n.language).format(
									notSharedWith(),
								),
							})}
						</span>
					) : null}
				</p>
			</div>
			<Show when={openDay()}>
				{(day) => (
					<SendouAnchoredPopover
						isOpen
						onOpenChange={(isOpen) => {
							if (!isOpen) closeDayEditor();
						}}
						triggerRef={() => popoverAnchor}
						aria-label={t("schedule:editor.editDay", {
							day: dayLabelText(day()),
						})}
					>
						<DayEditor
							day={openDaySeed() ?? day()}
							dayLabel={dayLabelText(day())}
							startWithNewRow={openDayAddRow()}
							onDraftChange={(draft) => {
								dayDraft = draft;
								const current = openDay();
								props.onPendingDraftChange?.(
									current
										? !isDeepEqual(dayFromDraft(current, draft), current)
										: false,
								);
							}}
							onRangeDelete={handleRangeDelete}
						/>
					</SendouAnchoredPopover>
				)}
			</Show>
		</div>
	);
}

function DayEditor(props: {
	/** The day as the editor opened, its draft starts from it. */
	day: AvailabilityEditorDay;
	dayLabel: string;
	/** Opens with an empty row already appended, for an "add time" entry point. */
	startWithNewRow: boolean;
	onDraftChange: (draft: DayDraft) => void;
	/** Called with the remaining draft after a range row is deleted; deletes commit instantly. */
	onRangeDelete: (draft: DayDraft) => void;
}) {
	const { t } = useTranslation(["schedule", "common", "forms"]);
	const noteId = createUniqueId();
	let nextId: number | undefined;
	const [ranges, setRanges] = createSignal<Array<DraftRange>>(() => {
		const existing = props.day.ranges.map((range, index) => ({
			id: index,
			start: DayTrack.minutesToTime(range.start),
			end: DayTrack.minutesToTime(range.end),
		}));

		return props.startWithNewRow || existing.length === 0
			? [...existing, { id: existing.length, start: "", end: "" }]
			: existing;
	});
	const [note, setNote] = createSignal(() => props.day.note);

	const update = (nextRanges: Array<DraftRange>, nextNote: string) => {
		setRanges(nextRanges);
		setNote(nextNote);
		props.onDraftChange({ ranges: nextRanges, note: nextNote });
	};

	return (
		<div class={styles.dayEditor}>
			<div class={styles.dayEditorTitle}>{props.dayLabel}</div>
			<For each={ranges()} keyed={(range) => range.id}>
				{(range) => (
					<div class={styles.dayEditorRange}>
						<TimeRangeFormField
							name={`range-${range().id}`}
							value={{ start: range().start, end: range().end }}
							onChange={(next) =>
								update(
									ranges().map((other) =>
										other.id === range().id
											? {
													...other,
													start: next?.start ?? "",
													end: next?.end ?? "",
												}
											: other,
									),
									note(),
								)
							}
							startLabel={t("forms:labels.start")}
							endLabel={t("forms:labels.end")}
						/>
						<SendouButton
							icon={<Trash />}
							variant="minimal-destructive"
							size="small"
							aria-label={t("common:actions.delete")}
							onClick={() => {
								const remaining = ranges().filter(
									(other) => other.id !== range().id,
								);
								update(remaining, note());
								props.onRangeDelete({ ranges: remaining, note: note() });
							}}
						/>
					</div>
				)}
			</For>
			<SendouButton
				icon={<Plus />}
				variant="minimal"
				size="small"
				class={styles.dayEditorAdd}
				onClick={() => {
					const id = nextId ?? props.day.ranges.length + 1;
					nextId = id + 1;
					update([...ranges(), { id, start: "", end: "" }], note());
				}}
			>
				{t("schedule:editor.addTime")}
			</SendouButton>
			<div>
				<Label
					for={noteId}
					valueLimits={{
						current: note().length,
						max: AVAILABILITY.DAY_NOTE_MAX_LENGTH,
					}}
				>
					{t("schedule:editor.note")}
				</Label>
				<Input
					id={noteId}
					value={note()}
					maxLength={AVAILABILITY.DAY_NOTE_MAX_LENGTH}
					onChange={(event) => update(ranges(), event.currentTarget.value)}
				/>
			</div>
		</div>
	);
}

const sameRange = (one: DayTimeRange, other: DayTimeRange) =>
	one.start === other.start && one.end === other.end;

const isBetween = (index: number, one: number, other: number) =>
	index >= Math.min(one, other) && index <= Math.max(one, other);
