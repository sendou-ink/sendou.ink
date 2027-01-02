import * as R from "remeda";
import { AVAILABILITY } from "~/features/availability/availability-constants";
import type { TimeRange } from "~/features/availability/availability-types";
import * as Availability from "~/features/availability/core/Availability";
import * as Scrim from "./core/Scrim";
import { LUTI_DIVS, SCRIM } from "./scrims-constants";
import type { LutiDiv, ScrimPost } from "./scrims-types";

export function listedPostsCutoff() {
	return Temporal.Now.instant().subtract({
		hours: SCRIM.LISTED_HOURS_AFTER_START,
	});
}

export const getPostRequestCensor =
	(userId: number) =>
	(post: ScrimPost): ScrimPost => {
		return {
			...post,
			requests: post.requests.filter((request) => {
				const isOwnPost = post.users.some((user) => user.id === userId);
				if (isOwnPost) {
					return true;
				}

				const isOwnRequest = request.users.some((user) => user.id === userId);
				return isOwnRequest;
			}),
		};
	};

export function dividePosts(posts: Array<ScrimPost>, userId?: number) {
	const grouped = R.groupBy(posts, (post) => {
		const isAccepted = post.requests.some((request) => request.isAccepted);
		const isParticipating = userId
			? Scrim.isParticipating(post, userId)
			: false;

		if (isAccepted && isParticipating) {
			return "BOOKED";
		}

		if (post.users.some((user) => user.id === userId)) {
			return "OWNED";
		}

		return "NEUTRAL";
	});

	return {
		owned: grouped.OWNED ?? [],
		neutral: grouped.NEUTRAL ?? [],
		booked: grouped.BOOKED ?? [],
	};
}

export const parseLutiDiv = (div: number): LutiDiv => {
	if (div === 0) return "X";

	return String(div) as LutiDiv;
};

/** The LUTI division (e.g. `"X"`, `"2"`) of a name like "LUTI: Season 15 - Division 2", or `null`. */
export const parseLutiDivFromName = (name: string): LutiDiv | null => {
	const match = name.match(/\bdiv(?:ision)?\.?\s*(X|11|10|[1-9])\b/i);
	if (!match) return null;

	const token = match[1].toUpperCase();
	return (LUTI_DIVS as readonly string[]).includes(token)
		? (token as LutiDiv)
		: null;
};

/** The season number of a LUTI name like "LUTI: Season 15 - Division 2", or `null`. */
export const parseLutiSeasonFromName = (name: string): number | null => {
	const match = name.match(/\bseason\s*(\d+)\b/i);
	if (!match) return null;

	return Number(match[1]);
};

export const serializeLutiDiv = (div: LutiDiv): number => {
	if (div === "X") return 0;

	return Number(div);
};

/** Starts a request can still be made for: the post's start, the half hours inside its flexibility and its end, past ones dropped. Once all have passed a flexible post keeps offering all of them, one with no flexibility offers `now` ("looking now"). */
export function requestStarts({
	post,
	now,
}: {
	post: Pick<ScrimPost, "startsAt" | "rangeEndsAt">;
	now: Temporal.Instant;
}): Array<Temporal.Instant> {
	if (!post.rangeEndsAt) {
		return Temporal.Instant.compare(post.startsAt, now) < 0
			? [now]
			: [post.startsAt];
	}

	const starts = generateTimeOptions(post.startsAt, post.rangeEndsAt);
	const upcoming = starts.filter(
		(startsAt) => Temporal.Instant.compare(startsAt, now) >= 0,
	);

	return upcoming.length > 0 ? upcoming : starts;
}

/** Start and flexibility of a post listed again: its own when it hasn't started yet, else cut down to the first start still ahead (its flexibility dropped when that is the last one). Null when no start is left. */
export function relistedTimes({
	post,
	now,
}: {
	post: Pick<ScrimPost, "startsAt" | "rangeEndsAt">;
	now: Temporal.Instant;
}): Pick<ScrimPost, "startsAt" | "rangeEndsAt"> | null {
	if (Temporal.Instant.compare(post.startsAt, now) >= 0) {
		return { startsAt: post.startsAt, rangeEndsAt: post.rangeEndsAt };
	}
	if (!post.rangeEndsAt) return null;

	const firstUpcoming = requestStarts({ post, now }).find(
		(startsAt) => Temporal.Instant.compare(startsAt, now) >= 0,
	);
	if (firstUpcoming === undefined) return null;

	return {
		startsAt: firstUpcoming,
		rangeEndsAt:
			Temporal.Instant.compare(firstUpcoming, post.rangeEndsAt) < 0
				? post.rangeEndsAt
				: null,
	};
}

/** The whole span the scrim could take up: earliest start still on offer to the end of a scrim from the latest one. */
export function postSpan({
	post,
	now,
}: {
	post: Pick<ScrimPost, "startsAt" | "rangeEndsAt">;
	now: Temporal.Instant;
}): TimeRange {
	const starts = requestStarts({ post, now });

	return {
		startsAt: starts[0],
		endsAt: starts[starts.length - 1].add({
			seconds: AVAILABILITY.SCRIM_COMMITMENT_SECONDS,
		}),
	};
}

/** @internal */
export function generateTimeOptions(
	from: Temporal.Instant,
	to: Temporal.Instant,
): Array<Temporal.Instant> {
	const toMinute = (time: Temporal.Instant) =>
		time.round({ smallestUnit: "minute", roundingMode: "floor" });

	const halfHours: Array<Temporal.Instant> = [];
	let halfHour = toMinute(from).round({
		smallestUnit: "minute",
		roundingIncrement: 30,
		roundingMode: "ceil",
	});
	while (Temporal.Instant.compare(halfHour, to) <= 0) {
		halfHours.push(halfHour);
		halfHour = halfHour.add({ minutes: 30 });
	}

	return R.pipe(
		[toMinute(from), ...halfHours, toMinute(to)],
		R.uniqueBy((time) => time.epochMilliseconds),
		R.sortBy((time) => time.epochMilliseconds),
	);
}

export function formatFlexTimeDisplay(
	startsAt: Temporal.Instant,
	endsAt: Temporal.Instant,
): string | null {
	const totalMinutes = Math.trunc(
		Availability.durationMinutes({ startsAt, endsAt }),
	);
	const hours = Math.floor(totalMinutes / 60);
	const remainingMinutes = totalMinutes % 60;

	if (hours > 0 && remainingMinutes > 0) {
		return `+${hours}h ${remainingMinutes}m`;
	}
	if (hours > 0) {
		return `+${hours}h`;
	}
	if (totalMinutes > 0) {
		return `+${totalMinutes}m`;
	}

	return null;
}
