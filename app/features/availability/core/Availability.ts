/**
 * Time ranges of reported availability as absolute times: the weeks they are reported for as a
 * timezone sees them, the range arithmetic taking commitments out of them, how one person fits an
 * event's window and the windows enough members of a roster are free for together.
 */
import * as R from "remeda";
import { earliest, latest } from "~/utils/dates";
import { AVAILABILITY } from "../availability-constants";
import type {
	BusyBlock,
	MemberAvailability,
	PlayableWindow,
	TimeRange,
	WindowAvailability,
} from "../availability-types";

const MONDAY = 1;
const SUNDAY = 7;

/**
 * The Monday 00:00 starting the week `time` falls in, as seen in `timezone`, or the week
 * `weekOffset` weeks away from it.
 */
export function weekStartsAt(
	time: Temporal.Instant,
	timezone: string,
	weekOffset = 0,
) {
	return weekRange(time, timezone, weekOffset).startsAt;
}

/**
 * The week `time` falls in, or the week `weekOffset` weeks away from it, `endsAt` being the next
 * Monday 00:00. Not always 7×24h: a week with a DST transition is an hour shorter or longer, which
 * is why the offset is counted in calendar weeks of `timezone` and not added to `time` beforehand.
 */
export function weekRange(
	time: Temporal.Instant,
	timezone: string,
	weekOffset = 0,
): TimeRange {
	const day = time.toZonedDateTimeISO(timezone).toPlainDate();
	const monday = day
		.subtract({ days: day.dayOfWeek - 1 })
		.add({ weeks: weekOffset });

	return {
		startsAt: monday.toZonedDateTime(timezone).toInstant(),
		endsAt: monday.add({ weeks: 1 }).toZonedDateTime(timezone).toInstant(),
	};
}

/** Whether `time` falls on a Monday in `timezone`. */
export function isFirstDayOfWeek(time: Temporal.Instant, timezone: string) {
	return time.toZonedDateTimeISO(timezone).dayOfWeek === MONDAY;
}

/** Whether `time` falls on a Sunday in `timezone`. */
export function isLastDayOfWeek(time: Temporal.Instant, timezone: string) {
	return time.toZonedDateTimeISO(timezone).dayOfWeek === SUNDAY;
}

/** ISO week number of the week the time falls in, as seen in `timezone`. */
export function isoWeekNumber(time: Temporal.Instant, timezone: string) {
	return time.toZonedDateTimeISO(timezone).weekOfYear!;
}

/** Whether the two week starts name the same week: closer than timezones can set them apart (hours, never days). */
export function isSameWeek(
	weekStart: Temporal.Instant,
	rangeStartsAt: Temporal.Instant,
) {
	return (
		Math.abs(weekStart.until(rangeStartsAt).seconds) <
		AVAILABILITY.WEEK_MATCH_MAX_DISTANCE_SECONDS
	);
}

/** `date` (`YYYY-MM-DD`) at `time` (`HH:mm`) in `timezone`. */
export function localToInstant({
	date,
	time,
	timezone,
}: {
	date: string;
	time: string;
	timezone: string;
}) {
	return Temporal.PlainDate.from(date)
		.toZonedDateTime({ timeZone: timezone, plainTime: time })
		.toInstant();
}

/**
 * `YYYY-MM-DD` of the time in `timezone`. A slot's day depends on who is looking,
 * so it is always resolved from the time, never from the day its author entered it on.
 */
export function dateInTimezone(time: Temporal.Instant, timezone: string) {
	return time.toZonedDateTimeISO(timezone).toPlainDate().toString();
}

/**
 * `YYYY-MM-DD` in `to` of a day saved as a date in `from`, mapped through that day's
 * noon in case the viewer has since moved. How day notes find their viewer-local day.
 */
export function dateAcrossTimezones({
	date,
	from,
	to,
}: {
	date: string;
	from: string;
	to: string;
}) {
	return dateInTimezone(
		localToInstant({ date, time: "12:00", timezone: from }),
		to,
	);
}

/** Whether the two ranges share any time at all. Ranges that merely touch do not overlap. */
export function overlaps(one: TimeRange, other: TimeRange) {
	return (
		Temporal.Instant.compare(one.startsAt, other.endsAt) < 0 &&
		Temporal.Instant.compare(other.startsAt, one.endsAt) < 0
	);
}

/** The ranges sorted and merged so that no two overlap or touch. Empty ranges are dropped. */
export function normalize(ranges: Array<TimeRange>): Array<TimeRange> {
	const sorted = ranges
		.filter(
			(range) => Temporal.Instant.compare(range.endsAt, range.startsAt) > 0,
		)
		.sort((a, b) => Temporal.Instant.compare(a.startsAt, b.startsAt));

	const merged: Array<TimeRange> = [];
	for (const range of sorted) {
		const previous = merged[merged.length - 1];

		if (
			previous &&
			Temporal.Instant.compare(range.startsAt, previous.endsAt) <= 0
		) {
			previous.endsAt = latest(previous.endsAt, range.endsAt);
		} else {
			merged.push({ ...range });
		}
	}

	return merged;
}

/** What is left of `ranges` once every busy block is cut out: a commitment always wins over what was reported. */
export function subtract(
	ranges: Array<TimeRange>,
	busy: Array<TimeRange>,
): Array<TimeRange> {
	let remaining = normalize(ranges);

	for (const block of normalize(busy)) {
		const next: Array<TimeRange> = [];

		for (const range of remaining) {
			if (!overlaps(range, block)) {
				next.push(range);
				continue;
			}

			if (Temporal.Instant.compare(range.startsAt, block.startsAt) < 0) {
				next.push({ startsAt: range.startsAt, endsAt: block.startsAt });
			}
			if (Temporal.Instant.compare(range.endsAt, block.endsAt) > 0) {
				next.push({ startsAt: block.endsAt, endsAt: range.endsAt });
			}
		}

		remaining = next;
	}

	return remaining;
}

/** The parts of the ranges inside `window`, sorted and merged. Keeps one week's view from picking up the next week's windows. */
export function clip(
	ranges: Array<TimeRange>,
	window: TimeRange,
): Array<TimeRange> {
	return normalize(ranges).flatMap((range) => {
		const startsAt = latest(range.startsAt, window.startsAt);
		const endsAt = earliest(range.endsAt, window.endsAt);

		return Temporal.Instant.compare(endsAt, startsAt) > 0
			? [{ startsAt, endsAt }]
			: [];
	});
}

/**
 * How one person's schedule relates to an event's window. A busy block overlapping it
 * wins over anything reported (committed elsewhere, schedule known or not). Otherwise the
 * slots cover the window (`available`, ranges as reported), part of it (`partial`, overlap
 * clipped to the window), miss it (`unavailable`) or do not exist (`unknown`).
 */
export function availabilityInWindow({
	reported,
	slots,
	busy,
	window,
}: {
	reported: boolean;
	slots: Array<TimeRange>;
	busy: Array<BusyBlock>;
	window: TimeRange;
}): WindowAvailability {
	const block = busy.find((candidate) => overlaps(candidate, window));
	if (block) return { status: "busy", block };

	if (!reported) return { status: "unknown" };

	const overlapping = normalize(slots).filter((range) =>
		overlaps(range, window),
	);
	if (overlapping.length === 0) return { status: "unavailable" };

	const covers = overlapping.some((range) => contains(range, window));

	return covers
		? { status: "available", ranges: overlapping }
		: { status: "partial", ranges: clip(overlapping, window) };
}

/**
 * Spans where `minPlayers` members (`FULL`) or one fewer (`ONE_SHORT`) are free throughout.
 * Windows shorter than `minDurationMinutes` are dropped, as is a `ONE_SHORT` window
 * containing a `FULL` one.
 */
export function playableWindows({
	members,
	minPlayers = AVAILABILITY.DEFAULT_MIN_PLAYERS,
	minDurationMinutes = AVAILABILITY.MIN_WINDOW_MINUTES,
}: {
	members: Array<MemberAvailability>;
	minPlayers?: number;
	minDurationMinutes?: number;
}): Array<PlayableWindow> {
	const segments = availabilitySegments(members);
	const isLongEnough = (window: TimeRange) =>
		durationMinutes(window) >= minDurationMinutes;

	const full = maximalWindows({ segments, threshold: minPlayers }).filter(
		isLongEnough,
	);

	const oneShort =
		minPlayers - 1 > 0
			? maximalWindows({ segments, threshold: minPlayers - 1 }).filter(
					(window) =>
						isLongEnough(window) &&
						!full.some((fullWindow) => contains(window, fullWindow)),
				)
			: [];

	return [
		...full.map((window) => ({ ...window, tier: "FULL" as const })),
		...oneShort.map((window) => ({ ...window, tier: "ONE_SHORT" as const })),
	];
}

/**
 * Splits the members' availability at every start/end into spans, each with the members free
 * throughout. Spans nobody is free in come out with an empty `userIds`.
 */
export function availabilitySegments(members: Array<MemberAvailability>) {
	const normalized = members.map((member) => ({
		userId: member.userId,
		ranges: normalize(member.ranges),
	}));

	const boundaries = R.pipe(
		normalized.flatMap((member) =>
			member.ranges.flatMap((range) => [range.startsAt, range.endsAt]),
		),
		R.uniqueBy((time) => time.epochMilliseconds),
		R.sort(Temporal.Instant.compare),
	);
	const boundaryIndexes = new Map(
		boundaries.map((time, index) => [time.epochMilliseconds, index]),
	);

	const segments = boundaries.slice(0, -1).map((startsAt, index) => ({
		startsAt,
		endsAt: boundaries[index + 1],
		userIds: [] as Array<number>,
	}));
	for (const { userId, ranges } of normalized) {
		for (const range of ranges) {
			const covered = segments.slice(
				boundaryIndexes.get(range.startsAt.epochMilliseconds),
				boundaryIndexes.get(range.endsAt.epochMilliseconds),
			);
			for (const segment of covered) segment.userIds.push(userId);
		}
	}

	return segments;
}

type AvailabilitySegment = ReturnType<typeof availabilitySegments>[number];

/** Longest windows over which at least `threshold` of the same members are free; windows inside a longer one are skipped. */
function maximalWindows({
	segments,
	threshold,
}: {
	segments: Array<AvailabilitySegment>;
	threshold: number;
}) {
	const windows: Array<TimeRange & { userIds: Array<number> }> = [];

	for (const [index, segment] of segments.entries()) {
		let userIds = segment.userIds;
		if (userIds.length < threshold) continue;

		let end = index;
		while (end + 1 < segments.length) {
			const next = segments[end + 1];
			if (!next.startsAt.equals(segments[end].endsAt)) break;

			const shared = userIds.filter((userId) => next.userIds.includes(userId));
			if (shared.length < threshold) break;

			userIds = shared;
			end += 1;
		}

		const endsAt = segments[end].endsAt;
		const previous = windows[windows.length - 1];
		if (previous && Temporal.Instant.compare(previous.endsAt, endsAt) >= 0)
			continue;

		windows.push({ startsAt: segment.startsAt, endsAt, userIds });
	}

	return windows;
}

export function durationMinutes(range: TimeRange) {
	return range.startsAt.until(range.endsAt).total("minutes");
}

/** Whether `time` is inside the range, its exclusive end left out. */
export function includes(range: TimeRange, time: Temporal.Instant) {
	return (
		Temporal.Instant.compare(time, range.startsAt) >= 0 &&
		Temporal.Instant.compare(time, range.endsAt) < 0
	);
}

/** Whether `inner` is fully inside `outer`, sharing an edge included. */
export function contains(outer: TimeRange, inner: TimeRange) {
	return (
		Temporal.Instant.compare(outer.startsAt, inner.startsAt) <= 0 &&
		Temporal.Instant.compare(outer.endsAt, inner.endsAt) >= 0
	);
}
