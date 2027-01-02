/**
 * What the team scene shows next to the team's mode record: the maps the team picked, or its members' best results,
 * either in the tournament's series or of the ones they highlighted on their profile. The producer picks one, the
 * scene falls back to the first available one when the pick isn't (no team picked maps, no series).
 */
import * as R from "remeda";
import {
	BEST_TIER_NUMBER,
	WORST_TIER_NUMBER,
} from "~/features/tournament/core/tiering";
import {
	BROADCAST_TEAM_SHOWCASE_MAX_RESULTS,
	BROADCAST_TEAM_SHOWCASES,
} from "../broadcast-cast-constants";
import type {
	BroadcastPlayerResult,
	BroadcastTeamShowcaseType,
} from "../broadcast-cast-types";

/** A result this many days older is worth half as much. */
const RECENCY_HALF_LIFE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** One result of one member, as read from the database. */
export interface MemberResult {
	userId: number;
	/** Same for the members of one team of one event. */
	teamKey: string;
	eventName: string;
	logoUrl: string | null;
	/** Timestamp (ms). */
	startTime: number;
	placement: number;
	participantCount: number | null;
	/** Lower is better (`TIER_TO_NUMBER`), `null` when not tiered. */
	tier: number | null;
}

/** The showcases the tournament has, in order of preference. */
export function available({
	hasTeamMapPools,
	hasSeries,
}: {
	/** Teams pick the maps of the tournament's map lists. */
	hasTeamMapPools: boolean;
	/** The tournament is an event of one of its organization's series. */
	hasSeries: boolean;
}): BroadcastTeamShowcaseType[] {
	return BROADCAST_TEAM_SHOWCASES.filter((type) => {
		if (type === "mapPool") return hasTeamMapPools;
		if (type === "seriesResults") return hasSeries;

		return true;
	});
}

/** The showcase the scene shows: the picked one when available, else the first available. */
export function resolve({
	picked,
	availableTypes,
}: {
	picked: BroadcastTeamShowcaseType;
	/** See {@link available}. */
	availableTypes: BroadcastTeamShowcaseType[];
}): BroadcastTeamShowcaseType {
	return availableTypes.includes(picked)
		? picked
		: (availableTypes[0] ?? picked);
}

/**
 * The members' best results, newest first. Each result is scored (see {@link score}): more of the active roster on it,
 * newer and, when `weighsTier`, of a better tier score higher. Going from the highest score down a result is shown
 * unless one of its members already is, so every member is on one row at most and members who played together share
 * it. Members not in the roster left out.
 */
export function bestResults({
	results,
	userIds,
	now,
	weighsTier,
}: {
	results: MemberResult[];
	/** The active roster in its order. */
	userIds: number[];
	/** Epoch milliseconds, as is a result's `startTime` */
	now: number;
	/** The tournament's tier counts, see {@link score}. */
	weighsTier: boolean;
}): BroadcastPlayerResult[] {
	const candidates = Object.values(
		R.groupBy(
			results.filter((result) => userIds.includes(result.userId)),
			(result) => result.teamKey,
		),
	).map((members) => ({
		...members[0],
		userIds: userIds.filter((userId) =>
			members.some((member) => member.userId === userId),
		),
	}));
	const ranked = R.sortBy(
		candidates,
		[
			(candidate) =>
				score({
					sharedCount: candidate.userIds.length,
					startTime: candidate.startTime,
					tier: weighsTier ? candidate.tier : null,
					now,
				}),
			"desc",
		],
		[(candidate) => candidate.startTime, "desc"],
	);

	const shownUserIds = new Set<number>();
	const picked: typeof candidates = [];
	for (const candidate of ranked) {
		if (picked.length === BROADCAST_TEAM_SHOWCASE_MAX_RESULTS) break;
		if (candidate.userIds.some((userId) => shownUserIds.has(userId))) continue;

		picked.push(candidate);
		for (const userId of candidate.userIds) shownUserIds.add(userId);
	}

	return R.sortBy(picked, [(result) => result.startTime, "desc"]).map(
		(result) => ({
			eventName: result.eventName,
			logoUrl: result.logoUrl,
			startTime: result.startTime,
			placement: result.placement,
			participantCount: result.participantCount,
			userIds: result.userIds,
		}),
	);
}

/**
 * How good a result is to show, three weights multiplied: the roster members on it (2 together = 2), its age (halved
 * every {@link RECENCY_HALF_LIFE_DAYS}) and its tier (X = 2 down to C and untiered = 1).
 */
function score({
	sharedCount,
	startTime,
	tier,
	now,
}: {
	sharedCount: number;
	startTime: number;
	tier: number | null;
	/** Epoch milliseconds, as is a result's `startTime` */
	now: number;
}) {
	const ageInDays = Math.max(0, Math.trunc((now - startTime) / DAY_MS));
	const recency = 0.5 ** (ageInDays / RECENCY_HALF_LIFE_DAYS);
	const tierWeight =
		tier === null
			? 1
			: 1 + (WORST_TIER_NUMBER - tier) / (WORST_TIER_NUMBER - BEST_TIER_NUMBER);

	return sharedCount * recency * tierWeight;
}
