import { earliest, latest } from "~/utils/dates";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

interface SetParticipant {
	otherUserId: number;
	type: "MATE" | "ENEMY";
	playedAt: Temporal.Instant;
}

/** `[week index, sets played]` for each week with at least one set, ascending. The index points to `weeks` of `summarize`. */
type SetsPerWeek = Array<[number, number]>;

/**
 * Buckets the user's sets per week and per player they played with or against.
 * The weeks span from the week of the user's first set to the week of their last, each given as the epoch milliseconds
 * its Monday starts at in UTC.
 */
export function summarize(participants: SetParticipant[]) {
	const weeks = weekStartsBetween(participants.map((p) => p.playedAt));
	const players = {
		MATE: new Map<number, SetsPerWeek>(),
		ENEMY: new Map<number, SetsPerWeek>(),
	};

	for (const participant of participants) {
		const weekIndex = Math.floor(
			(participant.playedAt.epochMilliseconds - weeks[0]) / WEEK_MS,
		);
		const setsPerWeek =
			players[participant.type].get(participant.otherUserId) ?? [];

		const week = setsPerWeek.find(([index]) => index === weekIndex);
		if (week) {
			week[1]++;
		} else {
			setsPerWeek.push([weekIndex, 1]);
		}

		players[participant.type].set(participant.otherUserId, setsPerWeek);
	}

	for (const setsPerWeek of [
		...players.MATE.values(),
		...players.ENEMY.values(),
	]) {
		setsPerWeek.sort((a, b) => a[0] - b[0]);
	}

	return { weeks, players };
}

/** Sets played per week with zeroes filled in for the weeks without any, as `{ x: week start, y: sets }` points. */
export function weeklyPoints({
	weeks,
	setsPerWeek,
}: {
	weeks: number[];
	setsPerWeek: SetsPerWeek;
}) {
	const setsByWeekIndex = new Map(setsPerWeek);

	return weeks.map((week, index) => ({
		x: week,
		y: setsByWeekIndex.get(index) ?? 0,
	}));
}

function weekStartsBetween([first, ...rest]: Temporal.Instant[]) {
	if (!first) return [];

	const firstDay = earliest(first, ...rest)
		.toZonedDateTimeISO("UTC")
		.startOfDay();
	const firstWeek = firstDay.subtract({ days: firstDay.dayOfWeek - 1 });
	const lastPlayedAt = latest(first, ...rest).epochMilliseconds;

	const result: number[] = [];
	for (
		let week = firstWeek.epochMilliseconds;
		week <= lastPlayedAt;
		week += WEEK_MS
	) {
		result.push(week);
	}

	return result;
}
