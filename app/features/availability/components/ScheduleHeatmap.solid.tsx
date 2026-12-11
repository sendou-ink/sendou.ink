// twin-of: ScheduleHeatmap.tsx@7b155ebff1ed
import * as R from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import type { TeamLoaderData } from "~/features/team/loaders/t.$customUrl.server";
import { getMemberRoleType } from "~/features/team/team-utils";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate } from "~/utils/dates";
import { AVAILABILITY } from "../availability-constants";
import type { DayTimeRange, TimeRange } from "../availability-types";
import * as Availability from "../core/Availability";
import * as DayTrack from "../core/DayTrack";
import type { TeamScheduleLoaderData } from "../loaders/t.$customUrl.schedule.server";
import { PlayableWindowsSummary, TierDot } from "./PlayableWindowsSummary";
import { useRangeText } from "./ScheduleDayCell";
import styles from "./ScheduleHeatmap.module.css";
import { ClockAxis, useClockWindow } from "./ScheduleTracks";
import trackStyles from "./ScheduleTracks.module.css";

/** One block per hour: a member counts in it when free for the whole hour. */
const CELL_MINUTES = 60;

type WeekData = NonNullable<TeamScheduleLoaderData["weeks"]>[number];
type TeamMember = TeamLoaderData["team"]["members"][number];
type MemberRow = WeekData["members"][number] & { member: TeamMember };

/**
 * The week as day tracks colored by whether enough of the counted members are free at once to play. Chips
 * pick who counts, so pairing off for a duo or pulling a sub in is the same view with fewer
 * or different members; the playable windows below follow the pick.
 */
export function ScheduleHeatmap(props: {
	week: WeekData;
	members: Array<TeamMember>;
}) {
	const { t } = useTranslation(["schedule"]);
	const rangeText = useRangeText();
	const { formatter: dayFormatter } = useDateTimeFormat({
		weekday: "short",
		day: "numeric",
	});

	const rows = createMemo(
		(): Array<MemberRow> =>
			props.week.members.flatMap((row) => {
				const member = props.members.find(
					(candidate) => candidate.id === row.userId,
				);

				return member ? [{ ...row, member }] : [];
			}),
	);
	const orderedRows = createMemo(() => [
		...rows().filter(({ member }) => getMemberRoleType(member) !== "OTHER"),
		...rows().filter(({ member }) => getMemberRoleType(member) === "OTHER"),
	]);

	const defaultSelectedIds = () =>
		rows()
			.filter(({ member }) => getMemberRoleType(member) !== "OTHER")
			.map((row) => row.userId);
	// the picked chips once toggled, until then the players
	const [chosenIds, setChosenIds] = createSignal<Array<number> | null>(null);
	const selectedIds = () => chosenIds() ?? defaultSelectedIds();
	const selectedRows = createMemo(() =>
		orderedRows().filter((row) => selectedIds().includes(row.userId)),
	);
	const [hoveredCell, setHoveredCell] = createSignal<HoveredCell | null>(null);
	const minPlayers = () =>
		Math.min(AVAILABILITY.DEFAULT_MIN_PLAYERS, selectedRows().length);

	const toDayRange = (
		range: TimeRange,
		day: WeekData["days"][number],
	): DayTimeRange => ({
		start: DayTrack.timestampToDayMinutes({
			date: day.date,
			timestamp: range.startsAt,
			timezone: props.week.timezone,
		}),
		end: DayTrack.timestampToDayMinutes({
			date: day.date,
			timestamp: range.endsAt,
			timezone: props.week.timezone,
		}),
	});

	const clockWindow = useClockWindow({
		fitTo: () =>
			rows().flatMap((row) =>
				row.days.flatMap((day, dayIndex) =>
					day.ranges.map((range) =>
						toDayRange(range, props.week.days[dayIndex]),
					),
				),
			),
	});

	const cellStarts = () =>
		R.range(
			0,
			(clockWindow.trackEnd() - clockWindow.trackStart()) / CELL_MINUTES,
		).map((index) => clockWindow.trackStart() + index * CELL_MINUTES);

	const dayViews = createMemo(() =>
		props.week.days.map((day, dayIndex) => ({
			day,
			dayIndex,
			cells: cellStarts().map((startMinutes) => {
				const startsAt = DayTrack.dayMinutesToTimestamp({
					date: day.date,
					minutes: startMinutes,
					timezone: props.week.timezone,
				});
				const endsAt = DayTrack.dayMinutesToTimestamp({
					date: day.date,
					minutes: startMinutes + CELL_MINUTES,
					timezone: props.week.timezone,
				});

				return {
					startMinutes,
					startsAt,
					endsAt,
					userIds: selectedRows()
						.filter((row) =>
							row.days[dayIndex].ranges.some(
								(range) => range.startsAt <= startsAt && range.endsAt >= endsAt,
							),
						)
						.map((row) => row.userId),
				};
			}),
			segments: Availability.availabilitySegments(
				selectedRows().map((row) => ({
					userId: row.userId,
					ranges: row.days[dayIndex].ranges,
				})),
			).filter((segment) => segment.userIds.length > 0),
		})),
	);

	const windows = createMemo(() =>
		Availability.playableWindows({
			members: selectedRows().map((row) => ({
				userId: row.userId,
				ranges: row.days.flatMap((day) => day.ranges),
			})),
			minPlayers: minPlayers(),
		}),
	);
	const dayTier = (dayIndex: number) => {
		const tiers = windows()
			.filter(
				(window) => dayIndexOf(window.startsAt, props.week.days) === dayIndex,
			)
			.map((window) => window.tier);

		if (tiers.includes("FULL")) return "FULL";
		if (tiers.includes("ONE_SHORT")) return "ONE_SHORT";
		return null;
	};

	const segmentTitle = (
		segment: ReturnType<typeof dayViews>[number]["segments"][number],
	) =>
		`${rangeText(segment)} · ${t("schedule:picker.free", {
			amount: segment.userIds.length,
		})} · ${segment.userIds
			.flatMap((userId) => {
				const username = rows().find((row) => row.userId === userId)?.member
					.username;

				return username ? [username] : [];
			})
			.join(", ")}`;

	const tierClass = (count: number) => {
		if (count === 0) return undefined;
		if (count >= minPlayers()) return styles.tierFull;
		if (count === minPlayers() - 1) return styles.tierOneShort;
		return styles.tierFew;
	};

	const unreportedNames = () =>
		selectedRows()
			.filter((row) => !row.reported)
			.map((row) => row.member.username);

	// the list variant skips the test id so the hidden copy of a day never doubles it
	const dayLabel = (dayIndex: number, { withTestId = false } = {}) => (
		<div class={trackStyles.dayLabel}>
			<span class={styles.dotSlot}>
				<Show when={dayTier(dayIndex)}>
					{(tier) => (
						<TierDot
							full={tier() === "FULL"}
							testId={withTestId ? `schedule-day-dot-${dayIndex}` : undefined}
						/>
					)}
				</Show>
			</span>
			{dayFormatter().format(props.week.days[dayIndex].noonAt)}
		</div>
	);

	return (
		<div class={["stack md", styles.heatmap]} data-testid="schedule-heatmap">
			<div class={styles.chips}>
				<For each={orderedRows()} keyed={(row) => row.userId}>
					{(row) => (
						<MemberChip
							row={row()}
							selected={selectedIds().includes(row().userId)}
							onToggle={() => {
								const ids = selectedIds();
								setChosenIds(
									ids.includes(row().userId)
										? ids.filter((id) => id !== row().userId)
										: [...ids, row().userId],
								);
							}}
						/>
					)}
				</For>
			</div>
			<div class={trackStyles.container}>
				<div class={trackStyles.tracks}>
					<ClockAxis
						clockWindow={clockWindow}
						dayStartsAt={databaseTimestampToDate(props.week.days[0].startsAt)}
					/>
					<For each={dayViews()} keyed={(view) => view.day.date}>
						{(view) => (
							<>
								{dayLabel(view().dayIndex, { withTestId: true })}
								{/** biome-ignore lint/a11y/noStaticElementInteractions: hover-only detail, the list view and summary carry the same info */}
								<div
									class={styles.cellRow}
									style={{ "--cells": String(view().cells.length) }}
									onMouseLeave={() => setHoveredCell(null)}
								>
									<For each={view().cells} keyed={(cell) => cell.startMinutes}>
										{(cell) => (
											// biome-ignore lint/a11y/noStaticElementInteractions: hover-only detail, the list view and summary carry the same info
											<div
												class={[styles.cell, tierClass(cell().userIds.length)]}
												onMouseEnter={(event) =>
													setHoveredCell({
														cell: cell(),
														anchor: tooltipAnchor(event.currentTarget),
													})
												}
												data-testid="schedule-heatmap-cell"
												data-count={cell().userIds.length}
											>
												{cell().userIds.length > 0
													? cell().userIds.length
													: null}
											</div>
										)}
									</For>
								</div>
								{/* keeps the day rows in step with the axis row's "later" expander */}
								<div />
							</>
						)}
					</For>
				</div>
				<div class={trackStyles.list}>
					<For each={dayViews()} keyed={(view) => view.day.date}>
						{(view) => (
							<div class={trackStyles.listDay}>
								<div class={trackStyles.listDayHeader}>
									{dayLabel(view().dayIndex)}
								</div>
								{view().segments.length === 0 ? (
									<span class="text-lighter text-xs">—</span>
								) : (
									<div class={trackStyles.listDayBody}>
										<For
											each={view().segments}
											keyed={(segment) => segment.startsAt}
										>
											{(segment) => (
												<span
													class={styles.listChip}
													title={segmentTitle(segment())}
												>
													<span
														class={[
															styles.legendSwatch,
															tierClass(segment().userIds.length),
														]}
													/>
													{rangeText(segment())} ·{" "}
													{t("schedule:picker.free", {
														amount: segment().userIds.length,
													})}
												</span>
											)}
										</For>
									</div>
								)}
							</div>
						)}
					</For>
				</div>
			</div>
			<Show when={hoveredCell()}>
				{(hovered) => (
					<div
						class={[
							styles.tooltip,
							{ [styles.tooltipBelow]: hovered().anchor.below },
						]}
						style={{
							left: `${hovered().anchor.x}px`,
							top: `${hovered().anchor.y}px`,
						}}
						data-testid="schedule-heatmap-tooltip"
					>
						<div class={styles.tooltipTime}>{rangeText(hovered().cell)}</div>
						<div class={styles.tooltipCount}>
							{t("schedule:scrims.availableOfRoster", {
								amount: hovered().cell.userIds.length,
								total: selectedRows().length,
							})}
						</div>
						<ul class={styles.tooltipMembers}>
							<For each={selectedRows()} keyed={(row) => row.userId}>
								{(row) => (
									<li
										class={[
											styles.tooltipMember,
											{
												[styles.tooltipMemberOff]:
													!hovered().cell.userIds.includes(row().userId),
											},
										]}
									>
										<span
											class={[
												styles.tooltipDot,
												{ [styles.tooltipDotUnknown]: !row().reported },
											]}
										/>
										{row().member.username}
										{!row().reported
											? ` · ${t("schedule:team.noSchedule")}`
											: null}
									</li>
								)}
							</For>
						</ul>
					</div>
				)}
			</Show>
			{selectedRows().length > 0 ? (
				<div class={styles.legend}>
					<span class={styles.legendItem}>
						<span class={[styles.legendSwatch, styles.tierFull]} />
						{t("schedule:picker.legend.full", { players: minPlayers() })}
					</span>
					{minPlayers() > 1 ? (
						<span class={styles.legendItem}>
							<span class={[styles.legendSwatch, styles.tierOneShort]} />
							{t("schedule:picker.legend.oneShort", {
								players: minPlayers() - 1,
							})}
						</span>
					) : null}
					{minPlayers() > 2 ? (
						<span class={styles.legendItem}>
							<span class={[styles.legendSwatch, styles.tierFew]} />
							{t("schedule:picker.free", {
								amount: minPlayers() === 3 ? "1" : `1–${minPlayers() - 2}`,
							})}
						</span>
					) : null}
				</div>
			) : null}
			{unreportedNames().length > 0 ? (
				<div
					class={styles.unreported}
					data-testid="schedule-heatmap-unreported"
				>
					{t("schedule:picker.noSchedule", {
						users: unreportedNames().join(", "),
					})}
				</div>
			) : null}
			<PlayableWindowsSummary windows={windows()} minPlayers={minPlayers()} />
		</div>
	);
}

function MemberChip(props: {
	row: MemberRow;
	selected: boolean;
	onToggle: () => void;
}) {
	const { t } = useTranslation(["schedule"]);

	return (
		<button
			type="button"
			class={styles.chip}
			aria-pressed={props.selected ? "true" : "false"}
			onClick={() => props.onToggle()}
			data-testid={`heatmap-member-${props.row.userId}`}
		>
			<Avatar user={props.row.member} size="xxxs" />
			<span class="truncate">{props.row.member.username}</span>
			{!props.row.reported ? (
				<span class={styles.chipUnknown} title={t("schedule:team.noSchedule")}>
					?
				</span>
			) : null}
		</button>
	);
}

interface HoveredCell {
	cell: { startsAt: number; endsAt: number; userIds: Array<number> };
	anchor: { x: number; y: number; below: boolean };
}

/** Under this far from the viewport top the tooltip opens below the cell instead of above. */
const TOOLTIP_FLIP_THRESHOLD_PX = 160;
/** Half the tooltip's max width, so a clamped anchor keeps it on screen. */
const TOOLTIP_EDGE_PX = 130;

function tooltipAnchor(element: HTMLElement): HoveredCell["anchor"] {
	const rect = element.getBoundingClientRect();
	const below = rect.top < TOOLTIP_FLIP_THRESHOLD_PX;

	return {
		x: R.clamp(rect.left + rect.width / 2, {
			min: TOOLTIP_EDGE_PX,
			max: window.innerWidth - TOOLTIP_EDGE_PX,
		}),
		y: below ? rect.bottom : rect.top,
		below,
	};
}

/** Index of the day a timestamp falls in, the last day whose midnight is not past it. */
function dayIndexOf(timestamp: number, days: Array<{ startsAt: number }>) {
	return R.findLastIndex(days, (day) => day.startsAt <= timestamp);
}
