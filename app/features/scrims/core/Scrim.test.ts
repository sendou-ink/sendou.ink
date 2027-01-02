import { describe, expect, test } from "vitest";
import { localTimeZone } from "~/utils/dates";
import { SCRIM_TRACKING_AUTO_LOCK_HOURS } from "../scrims-constants";
import type { ScrimFilters, ScrimPost } from "../scrims-types";
import {
	applyFilters,
	defaultFilters,
	filtersAreDefault,
	hasEnoughMembersToScrim,
	isAccepted,
	isParticipating,
	isTrackingLocked,
	lastReportedMap,
	nextMapIndex,
	participantIdsListFromAccepted,
	pickableSlots,
	resolvePoolCode,
	rosterFit,
	sideDisplayName,
	sideOfUser,
	teamPlayers,
} from "./Scrim";

const localTime = (wallClock: string) =>
	Temporal.PlainDateTime.from(wallClock)
		.toZonedDateTime(localTimeZone())
		.toInstant();

/** The given hour of 1970-01-01 in UTC. */
const evening = (hours: number) =>
	Temporal.Instant.fromEpochMilliseconds(hours * 60 * 60 * 1000);

type MockUser = { id: number };
type MockRequest = { isAccepted: boolean; users: MockUser[] };

function createPost(users: MockUser[], requests: MockRequest[]): ScrimPost {
	return {
		id: 1,
		users,
		requests,
		createdAt: "",
		updatedAt: "",
		title: "",
		description: "",
		status: "open",
		authorId: 0,
	} as unknown as ScrimPost;
}

describe("Scrim.hasEnoughMembersToScrim", () => {
	test.each([
		{ why: "a full roster", memberCount: 4, expected: true },
		{ why: "one member short", memberCount: 3, expected: false },
	])("$why", ({ memberCount, expected }) => {
		expect(
			hasEnoughMembersToScrim({ members: Array(memberCount).fill(null) }),
		).toBe(expected);
	});
});

describe("Scrim.participantIdsListFromAccepted", () => {
	test("returns only post users if no accepted request", () => {
		const post = createPost(
			[{ id: 10 }, { id: 20 }],
			[
				{
					isAccepted: false,
					users: [{ id: 30 }],
				},
			],
		);

		const result = participantIdsListFromAccepted(post);
		expect(result).toEqual([10, 20]);
	});

	test("returns post users and accepted request users", () => {
		const post = createPost(
			[{ id: 10 }, { id: 20 }],
			[
				{
					isAccepted: false,
					users: [{ id: 30 }],
				},
				{
					isAccepted: true,
					users: [{ id: 40 }, { id: 50 }],
				},
			],
		);

		const result = participantIdsListFromAccepted(post);
		expect(result).toEqual([10, 20, 40, 50]);
	});

	test("returns post users if accepted request has no users", () => {
		const post = createPost(
			[{ id: 10 }],
			[
				{
					isAccepted: true,
					users: [],
				},
			],
		);

		const result = participantIdsListFromAccepted(post);
		expect(result).toEqual([10]);
	});

	test("returns empty array if no users and no accepted request", () => {
		const post = createPost([], []);

		const result = participantIdsListFromAccepted(post);
		expect(result).toEqual([]);
	});
});

describe("Scrim.sideDisplayName", () => {
	test("returns the team name when team is set", () => {
		const result = sideDisplayName({
			team: { name: "Team Olive" },
			users: [{ username: "sendou", isOwner: true }],
		});
		expect(result).toBe("Team Olive");
	});

	test("falls back to {owner}'s pickup when team is null", () => {
		const result = sideDisplayName({
			team: null,
			users: [
				{ username: "alice", isOwner: false },
				{ username: "sendou", isOwner: true },
			],
		});
		expect(result).toBe("sendou's pickup");
	});

	test("names a pickup after its first member when nobody is marked as owner", () => {
		const result = sideDisplayName({
			team: null,
			users: [
				{ username: "alice", isOwner: false },
				{ username: "sendou", isOwner: false },
			],
		});
		expect(result).toBe("alice's pickup");
	});
});

describe("Scrim.applyFilters", () => {
	function createPostForFilters(
		startsAt: Temporal.Instant,
		rangeEndsAt?: Temporal.Instant,
		divs?: { min: string; max: string },
	): ScrimPost {
		return {
			id: 1,
			startsAt,
			rangeEndsAt: rangeEndsAt ? rangeEndsAt : null,
			divs: divs ? { min: divs.min as any, max: divs.max as any } : null,
			users: [],
			requests: [],
			canceled: null,
			createdAt: Temporal.Now.instant(),
			isPrivate: false,
			chatRoomId: null,
			text: "",
			maps: null,
			isScheduledForFuture: false,
			managedByAnyone: false,
			mapsTournament: null,
			permissions: {
				MANAGE_REQUESTS: [],
				CANCEL: [],
				DELETE_POST: [],
				MANAGE_TRACKING: [],
			},
			team: null,
		};
	}

	describe("with no filters", () => {
		test("returns true when all filters are null", () => {
			const post = createPostForFilters(localTime("2025-01-15T14:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});
	});

	describe("division filters", () => {
		test("returns true when post has no divs but filter has divs", () => {
			const post = createPostForFilters(localTime("2025-01-15T14:00"));
			const filters: ScrimFilters = {
				divs: { min: "5", max: "3" },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns true when only filter min is set and post max is at or above filter min", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "6", max: "3" },
			);
			const filters: ScrimFilters = {
				divs: { min: "5", max: null },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns false when only filter min is set and post max is below filter min", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "8", max: "6" },
			);
			const filters: ScrimFilters = {
				divs: { min: "5", max: null },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("returns true when only filter max is set and post min is at or below filter max", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "6", max: "2" },
			);
			const filters: ScrimFilters = {
				divs: { min: null, max: "5" },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns false when only filter max is set and post min is above filter max", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "3", max: "1" },
			);
			const filters: ScrimFilters = {
				divs: { min: null, max: "5" },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("returns true when post divs overlap with filter divs", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "5", max: "3" },
			);
			const filters: ScrimFilters = {
				divs: { min: "6", max: "2" },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns true when post divs exactly match filter divs", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "5", max: "3" },
			);
			const filters: ScrimFilters = {
				divs: { min: "5", max: "3" },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns false when post divs are too high for filter", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "3", max: "1" },
			);
			const filters: ScrimFilters = {
				divs: { min: "6", max: "4" },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("returns false when post divs are too low for filter", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "8", max: "6" },
			);
			const filters: ScrimFilters = {
				divs: { min: "5", max: "3" },
				weekdayTimes: null,
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test.each([
			{
				why: "post's lowest div is the filter's highest",
				postDivs: { min: "3", max: "1" },
				filterDivs: { min: "5", max: "3" },
			},
			{
				why: "post's highest div is the filter's lowest",
				postDivs: { min: "7", max: "5" },
				filterDivs: { min: "5", max: "3" },
			},
			{
				why: "post's highest div is the filter's only min",
				postDivs: { min: "7", max: "5" },
				filterDivs: { min: "5", max: null },
			},
			{
				why: "post's lowest div is the filter's only max",
				postDivs: { min: "5", max: "3" },
				filterDivs: { min: null, max: "5" },
			},
		] satisfies Array<{
			why: string;
			postDivs: { min: string; max: string };
			filterDivs: ScrimFilters["divs"];
		}>)(
			"keeps a post whose divs touch the filter's at the edge: $why",
			({ postDivs, filterDivs }) => {
				const post = createPostForFilters(
					localTime("2025-01-15T14:00"),
					undefined,
					postDivs,
				);

				expect(
					applyFilters(
						post,
						{ divs: filterDivs, weekdayTimes: null, weekendTimes: null },
						localTimeZone(),
					),
				).toBe(true);
			},
		);
	});

	describe("in a given time zone", () => {
		// Friday 16:00-18:00 in New York, Saturday 06:00-08:00 in Tokyo
		const post = createPostForFilters(
			Temporal.Instant.from("2025-01-17T21:00:00Z"),
			Temporal.Instant.from("2025-01-17T23:00:00Z"),
		);
		const TOKYO = "Asia/Tokyo";
		const NEW_YORK = "America/New_York";
		const AFTERNOON = { start: "15:00", end: "17:00" };
		const MORNING = { start: "07:00", end: "09:00" };

		test.each([
			{
				why: "a Friday afternoon there",
				timeZone: NEW_YORK,
				weekdayTimes: AFTERNOON,
				weekendTimes: MORNING,
				expected: true,
			},
			{
				why: "a Saturday morning there",
				timeZone: TOKYO,
				weekdayTimes: AFTERNOON,
				weekendTimes: MORNING,
				expected: true,
			},
			{
				why: "not a Saturday afternoon there",
				timeZone: TOKYO,
				weekdayTimes: MORNING,
				weekendTimes: AFTERNOON,
				expected: false,
			},
		])(
			"takes the post for $why",
			({ timeZone, weekdayTimes, weekendTimes, expected }) => {
				expect(
					applyFilters(
						post,
						{ divs: null, weekdayTimes, weekendTimes },
						timeZone,
					),
				).toBe(expected);
			},
		);
	});

	describe("weekday time filters", () => {
		test("returns true when the post starts exactly when the filter's time ends", () => {
			const post = createPostForFilters(localTime("2025-01-15T16:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns true when post time overlaps with weekday time filter", () => {
			const post = createPostForFilters(localTime("2025-01-15T14:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns false when post time is before weekday time filter", () => {
			const post = createPostForFilters(localTime("2025-01-15T08:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("returns false when post time is after weekday time filter", () => {
			const post = createPostForFilters(localTime("2025-01-15T18:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("returns true when post time range overlaps with weekday time filter", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T09:00"),
				localTime("2025-01-15T11:00"),
			);
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns false when post time range does not overlap with weekday time filter", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T06:00"),
				localTime("2025-01-15T08:00"),
			);
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("returns true when post time range ends exactly at the filter start edge", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T09:00"),
				localTime("2025-01-15T10:00"),
			);
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns true when a post time range crossing midnight overlaps the filter", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T23:00"),
				localTime("2025-01-16T01:00"),
			);
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "00:00", end: "02:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns true when a filter crossing midnight covers the post time", () => {
			const post = createPostForFilters(localTime("2025-01-15T21:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "20:00", end: "02:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});
	});

	describe("weekend time filters", () => {
		test("returns true when post time overlaps with weekend time filter on Saturday", () => {
			const post = createPostForFilters(localTime("2025-01-18T14:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: null,
				weekendTimes: { start: "10:00", end: "18:00" },
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns true when post time overlaps with weekend time filter on Sunday", () => {
			const post = createPostForFilters(localTime("2025-01-19T14:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: null,
				weekendTimes: { start: "10:00", end: "18:00" },
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns false when post time is outside weekend time filter", () => {
			const post = createPostForFilters(localTime("2025-01-18T20:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: null,
				weekendTimes: { start: "10:00", end: "18:00" },
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("ignores weekday time filter on weekends", () => {
			const post = createPostForFilters(localTime("2025-01-18T20:00"));
			const filters: ScrimFilters = {
				divs: null,
				weekdayTimes: { start: "10:00", end: "18:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});
	});

	describe("combined filters", () => {
		test("returns true when both div and time filters match", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "5", max: "3" },
			);
			const filters: ScrimFilters = {
				divs: { min: "6", max: "2" },
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(true);
		});

		test("returns false when div filter matches but time filter does not", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T18:00"),
				undefined,
				{ min: "5", max: "3" },
			);
			const filters: ScrimFilters = {
				divs: { min: "6", max: "2" },
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("returns false when time filter matches but div filter does not", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T14:00"),
				undefined,
				{ min: "8", max: "6" },
			);
			const filters: ScrimFilters = {
				divs: { min: "5", max: "3" },
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});

		test("returns false when neither filter matches", () => {
			const post = createPostForFilters(
				localTime("2025-01-15T18:00"),
				undefined,
				{ min: "8", max: "6" },
			);
			const filters: ScrimFilters = {
				divs: { min: "5", max: "3" },
				weekdayTimes: { start: "10:00", end: "16:00" },
				weekendTimes: null,
			};

			expect(applyFilters(post, filters, localTimeZone())).toBe(false);
		});
	});
});

describe("Scrim.sideOfUser", () => {
	test("returns ALPHA for users in the post's users list", () => {
		const post = createPost(
			[{ id: 1 }],
			[{ isAccepted: true, users: [{ id: 2 }] }],
		);
		expect(sideOfUser(post, 1)).toBe("ALPHA");
	});

	test("returns BRAVO for users in the accepted request's users list", () => {
		const post = createPost(
			[{ id: 1 }],
			[{ isAccepted: true, users: [{ id: 2 }] }],
		);
		expect(sideOfUser(post, 2)).toBe("BRAVO");
	});

	test("returns null for non-participants", () => {
		const post = createPost(
			[{ id: 1 }],
			[{ isAccepted: true, users: [{ id: 2 }] }],
		);
		expect(sideOfUser(post, 99)).toBeNull();
	});

	test("ignores users only in non-accepted requests", () => {
		const post = createPost(
			[{ id: 1 }],
			[{ isAccepted: false, users: [{ id: 2 }] }],
		);
		expect(sideOfUser(post, 2)).toBeNull();
	});
});

describe("Scrim.isTrackingLocked", () => {
	const ONE_HOUR_MS = 60 * 60 * 1000;
	const lockWindowMs = SCRIM_TRACKING_AUTO_LOCK_HOURS * ONE_HOUR_MS;
	const now = Temporal.Instant.fromEpochMilliseconds(1_000_000_000);
	const ago = (milliseconds: number) => now.subtract({ milliseconds });

	test("returns false when no map list submitted yet", () => {
		expect(isTrackingLocked({ startTime: ago(ONE_HOUR_MS), now })).toBe(false);
	});

	test("returns false just inside the auto-lock window from list submission", () => {
		const startTime = ago(lockWindowMs);
		const updatedAt = ago(lockWindowMs - ONE_HOUR_MS);
		expect(
			isTrackingLocked({ startTime, mapLists: [{ updatedAt }], now }),
		).toBe(false);
	});

	test("returns true just past the auto-lock window from list submission", () => {
		const startTime = ago(lockWindowMs * 2);
		const updatedAt = ago(lockWindowMs + ONE_HOUR_MS);
		expect(
			isTrackingLocked({ startTime, mapLists: [{ updatedAt }], now }),
		).toBe(true);
	});

	test("uses the most recent reported map as the reference point", () => {
		const startTime = ago(lockWindowMs * 2);
		expect(
			isTrackingLocked({
				startTime,
				maps: [{ reportedAt: ago(ONE_HOUR_MS) }],
				mapLists: [{ updatedAt: ago(lockWindowMs * 2) }],
				now,
			}),
		).toBe(false);
	});

	test("uses the most recent list update when there are no reported maps", () => {
		const startTime = ago(lockWindowMs * 2);
		expect(
			isTrackingLocked({
				startTime,
				mapLists: [
					{ updatedAt: ago(lockWindowMs * 2) },
					{ updatedAt: ago(ONE_HOUR_MS) },
				],
				now,
			}),
		).toBe(false);
	});

	test("returns false when the map list was submitted long before a scrim that just started", () => {
		const startTime = ago(ONE_HOUR_MS);
		const updatedAt = ago(lockWindowMs * 10);
		expect(
			isTrackingLocked({ startTime, mapLists: [{ updatedAt }], now }),
		).toBe(false);
	});

	test("returns true once the auto-lock window has elapsed since the start time", () => {
		const startTime = ago(lockWindowMs + ONE_HOUR_MS);
		const updatedAt = ago(lockWindowMs * 10);
		expect(
			isTrackingLocked({ startTime, mapLists: [{ updatedAt }], now }),
		).toBe(true);
	});

	test("returns false for a scrim that has not started yet", () => {
		const startTime = now.add({ milliseconds: lockWindowMs });
		const updatedAt = ago(lockWindowMs * 10);
		expect(
			isTrackingLocked({ startTime, mapLists: [{ updatedAt }], now }),
		).toBe(false);
	});

	test("returns false when no map list was ever submitted for a scrim that started long ago", () => {
		expect(isTrackingLocked({ startTime: ago(lockWindowMs * 10), now })).toBe(
			false,
		);
	});

	test("locks seconds after the auto-lock window has elapsed", () => {
		const realNow = Temporal.Instant.from("2025-06-01T20:00Z");
		const startTime = realNow.subtract({
			milliseconds: lockWindowMs + 10_000,
		});

		expect(
			isTrackingLocked({
				startTime,
				mapLists: [{ updatedAt: startTime }],
				now: realNow,
			}),
		).toBe(true);
	});
});

const freeFrom = (
	userId: number,
	startsAt: Temporal.Instant,
	endsAt: Temporal.Instant,
) => ({
	userId,
	ranges: [{ startsAt, endsAt }],
});

describe("Scrim.pickableSlots", () => {
	test("starts a slot the whole team is free for at its own start", () => {
		const members = [1, 2, 3, 4].map((userId) =>
			freeFrom(userId, evening(18), evening(23)),
		);

		expect(pickableSlots({ members, minPlayers: 4 })).toEqual([
			{
				startsAt: evening(18),
				endsAt: evening(23),
				userIds: [1, 2, 3, 4],
				tier: "FULL",
				fullSpan: null,
				pick: { startsAt: evening(18), rangeEnd: "+3hours" },
			},
		]);
	});

	test("starts a mixed slot where the whole team becomes free", () => {
		const members = [
			freeFrom(1, evening(18), evening(23)),
			freeFrom(2, evening(18), evening(23)),
			freeFrom(3, evening(18), evening(23)),
			freeFrom(4, evening(20), evening(23)),
		];

		expect(pickableSlots({ members, minPlayers: 4 })).toEqual([
			{
				startsAt: evening(18),
				endsAt: evening(23),
				userIds: [1, 2, 3],
				tier: "ONE_SHORT",
				fullSpan: {
					startsAt: evening(20),
					endsAt: evening(23),
					tier: "FULL",
					userIds: [1, 2, 3, 4],
				},
				pick: { startsAt: evening(20), rangeEnd: "+2hours" },
			},
		]);
	});

	test("leaves an hour of the slot to play, capped at the longest flexibility", () => {
		const twoHours = [1, 2, 3, 4].map((userId) =>
			freeFrom(userId, evening(18), evening(20)),
		);

		expect(pickableSlots({ members: twoHours, minPlayers: 4 })[0].pick).toEqual(
			{ startsAt: evening(18), rangeEnd: "+1hour" },
		);
	});

	test("gives an hour long slot no flexibility at all", () => {
		const oneHour = [1, 2, 3, 4].map((userId) =>
			freeFrom(userId, evening(18), evening(19)),
		);

		expect(pickableSlots({ members: oneHour, minPlayers: 4 })[0].pick).toEqual({
			startsAt: evening(18),
			rangeEnd: null,
		});
	});

	test("shows the longest whole-team span when the slot contains several", () => {
		const members = [
			freeFrom(1, evening(18), evening(23)),
			freeFrom(2, evening(18), evening(23)),
			freeFrom(3, evening(18), evening(23)),
			{
				userId: 4,
				ranges: [
					{ startsAt: evening(18), endsAt: evening(19) },
					{ startsAt: evening(20), endsAt: evening(23) },
				],
			},
		];

		const [slot] = pickableSlots({ members, minPlayers: 4 });

		expect(slot.fullSpan).toEqual({
			startsAt: evening(20),
			endsAt: evening(23),
			tier: "FULL",
			userIds: [1, 2, 3, 4],
		});
		expect(slot.pick.startsAt).toEqual(evening(20));
	});

	test("prefers the longer whole-team span over a later shorter one", () => {
		const members = [
			freeFrom(1, evening(18), evening(23)),
			freeFrom(2, evening(18), evening(23)),
			freeFrom(3, evening(18), evening(23)),
			{
				userId: 4,
				ranges: [
					{ startsAt: evening(18), endsAt: evening(21) },
					{ startsAt: evening(22), endsAt: evening(23) },
				],
			},
		];

		const [slot] = pickableSlots({ members, minPlayers: 4 });

		expect(slot.fullSpan).toMatchObject({
			startsAt: evening(18),
			endsAt: evening(21),
		});
	});

	test("shows each slot the whole-team span inside it, not another slot's", () => {
		const twoBlocks = [
			{ startsAt: evening(12), endsAt: evening(15) },
			{ startsAt: evening(18), endsAt: evening(23) },
		];
		const members = [
			...[1, 2, 3].map((userId) => ({ userId, ranges: twoBlocks })),
			{
				userId: 4,
				ranges: [
					{ startsAt: evening(13), endsAt: evening(15) },
					{ startsAt: evening(18), endsAt: evening(19) },
				],
			},
		];

		const slots = pickableSlots({ members, minPlayers: 4 });

		expect(slots.map((slot) => slot.fullSpan)).toMatchObject([
			{ startsAt: evening(13), endsAt: evening(15) },
			{ startsAt: evening(18), endsAt: evening(19) },
		]);
	});

	test("offers a pair a slot where only one of them is free", () => {
		const members = [
			freeFrom(1, evening(18), evening(21)),
			freeFrom(2, evening(19), evening(20)),
		];

		expect(pickableSlots({ members, minPlayers: 2 })).toMatchObject([
			{ startsAt: evening(18), endsAt: evening(21), tier: "ONE_SHORT" },
		]);
	});

	test("has no slots when the team is more than one player short", () => {
		const members = [
			freeFrom(1, evening(18), evening(21)),
			freeFrom(2, evening(18), evening(21)),
			freeFrom(3, evening(21), evening(23)),
			freeFrom(4, evening(21), evening(23)),
		];

		expect(pickableSlots({ members, minPlayers: 4 })).toEqual([]);
	});
});

describe("Scrim.teamPlayers", () => {
	const player = { id: 1, role: "FRONTLINE" as const, roleType: null };
	const coach = { id: 2, role: "COACH" as const, roleType: null };

	test("leaves the non-players out", () => {
		const members = [
			player,
			{ ...coach, id: 3 },
			...[4, 5, 6].map((id) => ({ ...player, id })),
		];

		expect(teamPlayers(members).map((member) => member.id)).toEqual([
			1, 4, 5, 6,
		]);
	});

	test("keeps everyone when the players alone could not field a team", () => {
		const members = [player, { ...player, id: 2 }, { ...player, id: 3 }, coach];

		expect(teamPlayers(members)).toHaveLength(4);
	});
});

describe("Scrim.rosterFit", () => {
	const free = (
		userId: number,
		startsAt: Temporal.Instant,
		endsAt: Temporal.Instant,
	) => ({
		userId,
		reported: true,
		ranges: [{ startsAt, endsAt }],
		busy: [],
	});

	test("measures the fit at the start the most of the roster is free for", () => {
		const members = [
			free(1, evening(18), evening(23)),
			free(2, evening(18), evening(23)),
			free(3, evening(18), evening(23)),
			free(4, evening(20), evening(23)),
		];

		const fit = rosterFit({
			starts: [evening(18), evening(19), evening(20)],
			members,
		});

		expect(fit?.startsAt).toEqual(evening(20));
		expect(fit?.availableCount).toBe(4);
		expect(fit?.window).toEqual({
			startsAt: evening(20),
			endsAt: evening(21.5),
		});
	});

	test("gives the earliest of equally good starts", () => {
		const members = [1, 2, 3, 4].map((userId) =>
			free(userId, evening(18), evening(23)),
		);

		expect(
			rosterFit({ starts: [evening(18), evening(19)], members })?.startsAt,
		).toEqual(evening(18));
	});

	test("leaves a member free for only part of the scrim out of the count", () => {
		const members = [
			free(1, evening(18), evening(23)),
			free(2, evening(18), evening(18.5)),
		];

		const fit = rosterFit({ starts: [evening(18)], members });

		expect(fit?.availableCount).toBe(1);
		expect(fit?.entries[1].availability.status).toBe("partial");
	});

	test("reports a member committed elsewhere as busy", () => {
		const members = [
			{
				...free(1, evening(18), evening(23)),
				busy: [
					{
						startsAt: evening(19),
						endsAt: evening(21),
						type: "tournament" as const,
						name: "ITZ",
					},
				],
			},
		];

		expect(
			rosterFit({ starts: [evening(19)], members })?.entries[0].availability
				.status,
		).toBe("busy");
	});

	test("returns null when nobody filled in the week", () => {
		const members = [1, 2].map((userId) => ({
			...free(userId, evening(18), evening(23)),
			reported: false,
			ranges: [],
		}));

		expect(rosterFit({ starts: [evening(18)], members })).toBeNull();
	});
});

describe("Scrim.isAccepted", () => {
	test.each([
		{ why: "no requests", requests: [], expected: false },
		{
			why: "only pending requests",
			requests: [{ isAccepted: false, users: [{ id: 2 }] }],
			expected: false,
		},
		{
			why: "an accepted request",
			requests: [
				{ isAccepted: false, users: [{ id: 2 }] },
				{ isAccepted: true, users: [{ id: 3 }] },
			],
			expected: true,
		},
	])("$why -> $expected", ({ requests, expected }) => {
		expect(isAccepted(createPost([{ id: 1 }], requests))).toBe(expected);
	});
});

describe("Scrim.isParticipating", () => {
	const post = createPost(
		[{ id: 1 }],
		[{ isAccepted: false, users: [{ id: 2 }] }],
	);

	test.each([
		{ why: "a user of the post", userId: 1, expected: true },
		{ why: "a user of a pending request", userId: 2, expected: true },
		{ why: "anyone else", userId: 3, expected: false },
	])("$why -> $expected", ({ userId, expected }) => {
		expect(isParticipating(post, userId)).toBe(expected);
	});
});

describe("Scrim.resolvePoolCode", () => {
	test.each([
		[1, "SC2"],
		[9, "SC1"],
		[17, "SC9"],
	])("post %i plays in pool %s", (postId, expected) => {
		expect(resolvePoolCode(postId)).toBe(expected);
	});
});

describe("Scrim.defaultFilters", () => {
	test("sets no filter", () => {
		expect(defaultFilters()).toEqual({
			weekdayTimes: null,
			weekendTimes: null,
			divs: null,
		});
	});
});

describe("Scrim.filtersAreDefault", () => {
	test.each([
		{ why: "no filter set", filters: defaultFilters(), expected: true },
		{
			why: "a div filter set",
			filters: { ...defaultFilters(), divs: { min: "5", max: "1" } },
			expected: false,
		},
		{
			why: "a time filter set",
			filters: {
				...defaultFilters(),
				weekdayTimes: { start: "18:00", end: "22:00" },
			},
			expected: false,
		},
	] satisfies Array<{ why: string; filters: ScrimFilters; expected: boolean }>)(
		"$why -> $expected",
		({ filters, expected }) => {
			expect(filtersAreDefault(filters)).toBe(expected);
		},
	);
});

describe("Scrim.nextMapIndex", () => {
	test.each([
		{ why: "no maps yet", indexes: [], expected: 0 },
		{ why: "maps in order", indexes: [0, 1], expected: 2 },
		{ why: "maps out of order", indexes: [2, 0, 1], expected: 3 },
	])("$why -> $expected", ({ indexes, expected }) => {
		expect(nextMapIndex(indexes.map((index) => ({ index })))).toBe(expected);
	});
});

describe("Scrim.lastReportedMap", () => {
	test("returns the reported map with the highest index", () => {
		const maps = [
			{
				index: 1,
				reportedAt: Temporal.Instant.fromEpochMilliseconds(200 * 1000),
			},
			{
				index: 0,
				reportedAt: Temporal.Instant.fromEpochMilliseconds(300 * 1000),
			},
			{ index: 2, reportedAt: null },
		];

		expect(lastReportedMap(maps)).toBe(maps[0]);
	});

	test("returns undefined when no map is reported", () => {
		expect(lastReportedMap([{ index: 0, reportedAt: null }])).toBeUndefined();
	});
});
