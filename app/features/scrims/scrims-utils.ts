import { differenceInMinutes, sub } from "date-fns";
import * as R from "remeda";
import { AVAILABILITY } from "~/features/availability/availability-constants";
import type { TimeRange } from "~/features/availability/availability-types";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import * as Scrim from "./core/Scrim";
import { LUTI_DIVS, SCRIM } from "./scrims-constants";
import type { LutiDiv, ScrimPost } from "./scrims-types";

/** Database timestamp of the earliest start a post can have and still be listed. */
export function listedPostsCutoff() {
	return dateToDatabaseTimestamp(
		sub(new Date(), { hours: SCRIM.LISTED_HOURS_AFTER_START }),
	);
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
	now: number;
}): Array<number> {
	if (!post.rangeEndsAt) {
		return post.startsAt >= now ? [post.startsAt] : [now];
	}

	const starts = generateTimeOptions(
		databaseTimestampToDate(post.startsAt),
		databaseTimestampToDate(post.rangeEndsAt),
	).map((timestamp) => dateToDatabaseTimestamp(new Date(timestamp)));
	const upcoming = starts.filter((startsAt) => startsAt >= now);

	return upcoming.length > 0 ? upcoming : starts;
}

/** Start and flexibility of a post listed again: its own when it hasn't started yet, else cut down to the first start still ahead (its flexibility dropped when that is the last one). Null when no start is left. */
export function relistedTimes({
	post,
	now,
}: {
	post: Pick<ScrimPost, "startsAt" | "rangeEndsAt">;
	now: number;
}): Pick<ScrimPost, "startsAt" | "rangeEndsAt"> | null {
	if (post.startsAt >= now) {
		return { startsAt: post.startsAt, rangeEndsAt: post.rangeEndsAt };
	}
	if (!post.rangeEndsAt) return null;

	const firstUpcoming = requestStarts({ post, now }).find(
		(startsAt) => startsAt >= now,
	);
	if (firstUpcoming === undefined) return null;

	return {
		startsAt: firstUpcoming,
		rangeEndsAt: firstUpcoming < post.rangeEndsAt ? post.rangeEndsAt : null,
	};
}

/** The whole span the scrim could take up: earliest start still on offer to the end of a scrim from the latest one. */
export function postSpan({
	post,
	now,
}: {
	post: Pick<ScrimPost, "startsAt" | "rangeEndsAt">;
	now: number;
}): TimeRange {
	const starts = requestStarts({ post, now });

	return {
		startsAt: starts[0],
		endsAt: starts[starts.length - 1] + AVAILABILITY.SCRIM_COMMITMENT_SECONDS,
	};
}

/** @internal */
export function generateTimeOptions(startDate: Date, endDate: Date): number[] {
	const timestamps = new Set<number>();

	const clearSubMinutes = (date: Date) => {
		const cleared = new Date(date);
		cleared.setUTCSeconds(0, 0);
		return cleared;
	};

	timestamps.add(clearSubMinutes(startDate).getTime());
	timestamps.add(clearSubMinutes(endDate).getTime());

	const currentDate = clearSubMinutes(startDate);
	const minutes = currentDate.getUTCMinutes();

	if (minutes > 0 && minutes < 30) {
		currentDate.setUTCMinutes(30, 0, 0);
	} else if (minutes > 30) {
		currentDate.setUTCHours(currentDate.getUTCHours() + 1, 0, 0, 0);
	}

	while (currentDate <= endDate) {
		timestamps.add(currentDate.getTime());
		currentDate.setUTCMinutes(currentDate.getUTCMinutes() + 30);
	}

	return Array.from(timestamps).sort((a, b) => a - b);
}

export function formatFlexTimeDisplay(
	startTimestamp: number,
	endTimestamp: number,
): string | null {
	const totalMinutes = differenceInMinutes(
		databaseTimestampToDate(endTimestamp),
		databaseTimestampToDate(startTimestamp),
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
