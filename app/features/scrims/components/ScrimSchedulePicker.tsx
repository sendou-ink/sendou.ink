import * as R from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import { useUser } from "~/features/auth/core/user";
import type {
	DayTimeRange,
	TimeRange,
} from "~/features/availability/availability-types";
import {
	ClockAxis,
	type ClockWindow,
	TrackTicks,
	useClockWindow,
} from "~/features/availability/components/ScheduleTracks";
import trackStyles from "~/features/availability/components/ScheduleTracks.module.css";
import { WeekToggle } from "~/features/availability/components/WeekToggle";
import * as Availability from "~/features/availability/core/Availability";
import type { RosterScheduleData } from "~/features/availability/core/ScheduleViews.server";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { latest } from "~/utils/dates";
import type { ScrimPostFormData } from "../api/scrim-post-queries";
import * as Scrim from "../core/Scrim";
import { SCRIM } from "../scrims-constants";
import styles from "./ScrimSchedulePicker.module.css";

type Week = RosterScheduleData["weeks"][number];
type Day = Week["days"][number];
/** The "With" field as the form holds it while it is being filled in. */
type FromValue =
	| { mode: "TEAM"; teamId: number }
	| { mode: "PICKUP"; users: Array<number | null | undefined> };

interface DaySlot extends Scrim.PickableSlot {
	/** The slot on its day's track, in minutes from that day's midnight. */
	range: DayTimeRange;
	/** The part of it the whole team is free for, on the same track. */
	fullRange: DayTimeRange | null;
}

/**
 * The roster's merged free time as a week of day tracks; a click fills in the post's start and
 * flexibility. Follows the "With" field, so it only appears once a team or full pick-up is picked.
 * Only a prefill: the start inputs stay authoritative, an uncovered start is warned about, never blocked.
 */
export function ScrimSchedulePicker(props: {
	schedule: RosterScheduleData;
	scheduleUsers: ScrimPostFormData["scheduleUsers"];
	teams: ScrimPostFormData["teams"];
	from: FromValue;
	at: Temporal.Instant | undefined;
	onPick: (pick: { at: Temporal.Instant; rangeEnd: string | null }) => void;
}) {
	const user = useUser();

	const roster = createMemo(() =>
		rosterUserIds({
			from: props.from,
			teams: props.teams,
			viewerId: user()?.id,
		}),
	);

	return (
		<Show when={roster().length >= SCRIM.MIN_MEMBERS_PER_TEAM}>
			<RosterTimeline
				schedule={props.schedule}
				names={[
					...props.teams.flatMap((team) => team.members),
					...props.scheduleUsers,
					...(user() ? [user()!] : []),
				]}
				roster={roster()}
				at={props.at}
				onPick={props.onPick}
			/>
		</Show>
	);
}

function RosterTimeline(props: {
	schedule: RosterScheduleData;
	/** Everyone whose name the timeline may need, the viewer included. */
	names: Array<{ id: number; username: string }>;
	roster: Array<number>;
	at: Temporal.Instant | undefined;
	onPick: (pick: { at: Temporal.Instant; rangeEnd: string | null }) => void;
}) {
	const { t } = useTranslation(["schedule"]);
	const [weekIndex, setWeekIndex] = createSignal(0);
	const { formatter: dayFormatter } = useDateTimeFormat({
		weekday: "short",
		day: "numeric",
	});
	const { formatter: timeFormatter } = useDateTimeFormat({
		hour: "numeric",
		minute: "2-digit",
	});

	const week = () => props.schedule.weeks[weekIndex()];
	const minPlayers = () =>
		Math.min(SCRIM.MIN_MEMBERS_PER_TEAM, props.roster.length);

	const memberById = createMemo(
		() =>
			new Map(props.schedule.members.map((member) => [member.userId, member])),
	);

	const dayRows = createMemo(() => {
		const currentWeek = week();
		// only what can still be posted for: a start earlier today, let alone
		// earlier this week, is not a start the form would accept
		const pickableWeek = {
			startsAt: latest(currentWeek.startsAt, props.schedule.now),
			endsAt: currentWeek.endsAt,
		};
		const slots = Scrim.pickableSlots({
			members: props.roster.map((userId) => ({
				userId,
				ranges: Availability.clip(
					memberById().get(userId)?.ranges ?? [],
					pickableWeek,
				),
			})),
			minPlayers: minPlayers(),
		});

		return currentWeek.days.map((day) => ({
			day,
			slots: slotsOfDay({ slots, day }),
		}));
	});
	const clockWindow = useClockWindow({
		fitTo: () =>
			dayRows().flatMap((row) => row.slots.map((slot) => slot.range)),
	});

	const nameById = createMemo(
		() => new Map(props.names.map((member) => [member.id, member.username])),
	);
	const namesOf = (userIds: Array<number>) =>
		userIds.flatMap((userId) => {
			const username = nameById().get(userId);

			return username ? [username] : [];
		});
	const unknownUserIds = () =>
		props.roster.filter(
			(userId) =>
				!memberById()
					.get(userId)
					?.reportedWeekStarts.some((start) => start.equals(week().startsAt)),
		);
	const unknownUsersText = () => {
		const unknownNamed = namesOf(unknownUserIds());
		const unknownUnnamed = unknownUserIds().length - unknownNamed.length;

		return [
			...unknownNamed,
			...(unknownUnnamed > 0
				? [t("schedule:picker.andOthers", { amount: unknownUnnamed })]
				: []),
		].join(", ");
	};

	const isPicked = (slot: Scrim.PickableSlot) =>
		props.at ? slot.pick.startsAt.equals(props.at) : false;

	const pick = (slot: Scrim.PickableSlot) =>
		props.onPick({
			at: slot.pick.startsAt,
			rangeEnd: slot.pick.rangeEnd,
		});

	const rangeText = (range: TimeRange) =>
		`${timeFormatter().format(range.startsAt)} – ${timeFormatter().format(range.endsAt)}`;
	const freeText = (slot: DaySlot) =>
		t("schedule:picker.free", {
			amount: slot.userIds.length,
		});

	return (
		<section class={styles.picker} data-testid="scrim-schedule-picker">
			<div class={styles.header}>
				<h3 class={styles.heading}>{t("schedule:picker.title")}</h3>
				<WeekToggle
					name="scrim-schedule-week"
					value={weekIndex() === 0 ? "current" : "next"}
					onChange={(value) => setWeekIndex(value === "next" ? 1 : 0)}
				/>
			</div>
			<div class={trackStyles.container}>
				<div class={trackStyles.tracks}>
					<ClockAxis
						clockWindow={clockWindow}
						dayStartsAt={week().days[0].startsAt}
					/>
					<For
						each={dayRows()}
						keyed={(row) => row.day.startsAt.epochMilliseconds}
					>
						{(row) => (
							<>
								<div class={trackStyles.dayLabel}>
									{dayFormatter().format(row().day.noonAt)}
								</div>
								<div class={trackStyles.track}>
									<TrackTicks clockWindow={clockWindow} />
									<For
										each={row().slots}
										keyed={(slot) => slot.startsAt.epochMilliseconds}
									>
										{(slot) => (
											<SlotBar
												clockWindow={clockWindow}
												slot={slot()}
												label={`${rangeText(slot())} · ${freeText(slot())}`}
												members={namesOf(slot().userIds).join(", ")}
												isPicked={isPicked(slot())}
												onPick={() => pick(slot())}
											/>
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
					<For
						each={dayRows()}
						keyed={(row) => row.day.startsAt.epochMilliseconds}
					>
						{(row) => (
							<div class={trackStyles.listDay}>
								<div class={trackStyles.listDayHeader}>
									{dayFormatter().format(row().day.noonAt)}
								</div>
								{row().slots.length === 0 ? (
									<span class="text-lighter text-xs">—</span>
								) : (
									<div class={trackStyles.listDayBody}>
										<For
											each={row().slots}
											keyed={(slot) => slot.startsAt.epochMilliseconds}
										>
											{(slot) => (
												<button
													type="button"
													class={[
														trackStyles.timeChip,
														styles.slotChip,
														{
															[styles.oneShort]: slot().tier === "ONE_SHORT",
															[styles.picked]: isPicked(slot()),
														},
													]}
													title={namesOf(slot().userIds).join(", ")}
													onClick={() => pick(slot())}
												>
													{rangeText(slot())} · {freeText(slot())}
												</button>
											)}
										</For>
									</div>
								)}
							</div>
						)}
					</For>
				</div>
			</div>
			<Legend minPlayers={minPlayers()} />
			{unknownUserIds().length > 0 ? (
				<div class={styles.unknown} data-testid="scrim-schedule-unknown">
					{t("schedule:picker.noSchedule", {
						users: unknownUsersText(),
					})}
				</div>
			) : null}
		</section>
	);
}

function SlotBar(props: {
	clockWindow: ClockWindow;
	slot: DaySlot;
	label: string;
	/** Who is free for the whole slot, named on hover. */
	members: string;
	isPicked: boolean;
	onPick: () => void;
}) {
	const barStart = () => props.clockWindow.pct(props.slot.range.start);
	const barEnd = () => props.clockWindow.pct(props.slot.range.end);

	const withinBar = (minutes: number) =>
		((props.clockWindow.pct(minutes) - barStart()) / (barEnd() - barStart())) *
		100;

	return (
		<Show when={barEnd() > barStart()}>
			<button
				type="button"
				class={[
					styles.slotBar,
					{
						[styles.oneShort]: props.slot.tier === "ONE_SHORT",
						[styles.picked]: props.isPicked,
					},
				]}
				style={props.clockWindow.barStyle(props.slot.range)}
				title={
					props.members ? `${props.label} · ${props.members}` : props.label
				}
				aria-label={props.label}
				data-testid="scrim-schedule-slot"
				data-tier={props.slot.tier}
				data-picked={props.isPicked ? "true" : undefined}
				onClick={() => props.onPick()}
			>
				<Show when={props.slot.fullRange}>
					{(fullRange) => (
						<span
							class={styles.slotFull}
							style={{
								left: `${withinBar(fullRange().start)}%`,
								right: `${100 - withinBar(fullRange().end)}%`,
							}}
						/>
					)}
				</Show>
				<span class={[styles.slotLabel, "truncate"]}>{props.label}</span>
			</button>
		</Show>
	);
}

function Legend(props: { minPlayers: number }) {
	const { t } = useTranslation(["schedule"]);

	return (
		<div class={styles.legend}>
			<span class={styles.legendItem}>
				<span class={styles.slotSwatch} />
				{t("schedule:picker.legend.full", { players: props.minPlayers })}
			</span>
			{props.minPlayers > 1 ? (
				<span class={styles.legendItem}>
					<span class={[styles.slotSwatch, styles.oneShort]} />
					{t("schedule:picker.legend.oneShort", {
						players: props.minPlayers - 1,
					})}
				</span>
			) : null}
		</div>
	);
}

function rosterUserIds(args: {
	from: FromValue;
	teams: ScrimPostFormData["teams"];
	viewerId?: number;
}): Array<number> {
	if (!args.viewerId) return [];

	if (args.from.mode === "PICKUP") {
		return R.unique([
			args.viewerId,
			...args.from.users.filter((userId) => typeof userId === "number"),
		]);
	}

	const teamId = args.from.teamId;
	const team = args.teams.find((candidate) => candidate.id === teamId);
	if (!team) return [];

	return R.unique([
		args.viewerId,
		...Scrim.teamPlayers(team.members).map((member) => member.id),
	]);
}

function slotsOfDay({
	slots,
	day,
}: {
	slots: Array<Scrim.PickableSlot>;
	day: Day;
}): Array<DaySlot> {
	return slots
		.filter((slot) => withinDay(slot.startsAt, day))
		.map((slot) => ({
			...slot,
			range: dayRange(slot, day),
			fullRange: slot.fullSpan ? dayRange(slot.fullSpan, day) : null,
		}));
}

const withinDay = (time: Temporal.Instant, day: Day) =>
	Temporal.Instant.compare(time, day.startsAt) >= 0 &&
	Temporal.Instant.compare(time, day.endsAt) < 0;

const dayRange = (range: TimeRange, day: Day) => ({
	start: Availability.durationMinutes({
		startsAt: day.startsAt,
		endsAt: range.startsAt,
	}),
	end: Availability.durationMinutes({
		startsAt: day.startsAt,
		endsAt: range.endsAt,
	}),
});
