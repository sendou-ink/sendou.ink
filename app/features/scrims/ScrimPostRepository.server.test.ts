import { add, sub } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as AssociationFactory from "~/db/seed/factories/AssociationFactory";
import * as FriendshipFactory from "~/db/seed/factories/FriendshipFactory";
import * as ScrimPostFactory from "~/db/seed/factories/ScrimPostFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import {
	databaseTimestampToInstant,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import { DuplicateEntryError } from "~/utils/errors";
import { withNoUser, withUserId } from "~/utils/Test";
import type { AssociationVisibility } from "../associations/associations-types";
import * as ScrimPostRepository from "./ScrimPostRepository.server";
import { SCRIM } from "./scrims-constants";

const users = UserFactory.pool();

const BOOKED_AT = add(new Date(), { hours: 10 });

/** In whole seconds, as the database returns it. */
const instant = (date: Date) =>
	databaseTimestampToInstant(dateToDatabaseTimestamp(date));

const WINDOW = {
	startTime: instant(sub(BOOKED_AT, { hours: 1 })),
	endTime: instant(add(BOOKED_AT, { hours: 1 })),
};

/**
 * A "flexible time" post whose window opened `windowOpensInMinutes` from now,
 * booked by a request that picked a start `bookedInMinutes` from now.
 */
async function createBookedRangeScrim({
	windowOpensInMinutes,
	bookedInMinutes,
}: {
	windowOpensInMinutes: number;
	bookedInMinutes: number;
}) {
	const now = new Date();
	const bookedAt = add(now, { minutes: bookedInMinutes });

	const { id } = await ScrimPostFactory.create(
		{
			startsAt: instant(add(now, { minutes: windowOpensInMinutes })),
			rangeEndsAt: instant(add(now, { minutes: windowOpensInMinutes + 120 })),
			users: [{ userId: users.id(1), isOwner: 1 }],
		},
		{
			requests: [
				{
					startsAt: instant(bookedAt),
					users: [{ userId: users.id(2), isOwner: 1 }],
					isAccepted: true,
				},
			],
		},
	);

	return { id, bookedAt: instant(bookedAt) };
}

describe("findPendingOverlapsForUsers", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("returns a specific-time pending post in window with its member ids", async () => {
		const { id: postId } = await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [
				{ userId: users.id(1), isOwner: 1 },
				{ userId: users.id(2), isOwner: 0 },
			],
		});

		const { posts } = await ScrimPostRepository.findPendingOverlapsForUsers({
			userIds: [users.id(1)],
			...WINDOW,
			excludePostId: -1,
		});

		expect(posts).toHaveLength(1);
		expect(posts[0]!.id).toBe(postId);
		expect(posts[0]!.memberIds.sort((a, b) => a - b)).toEqual(
			[users.id(1), users.id(2)].sort((a, b) => a - b),
		);
	});

	test("returns a ranged post whose interval overlaps the window even if its start is outside", async () => {
		const { id: postId } = await ScrimPostFactory.create({
			startsAt: instant(sub(BOOKED_AT, { hours: 2 })),
			rangeEndsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});

		const { posts } = await ScrimPostRepository.findPendingOverlapsForUsers({
			userIds: [users.id(1)],
			...WINDOW,
			excludePostId: -1,
		});

		expect(posts.map((p) => p.id)).toEqual([postId]);
	});

	test("does not return a ranged post whose interval does not overlap the window", async () => {
		await ScrimPostFactory.create({
			startsAt: instant(sub(BOOKED_AT, { hours: 5 })),
			rangeEndsAt: instant(sub(BOOKED_AT, { hours: 3 })),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});

		const { posts } = await ScrimPostRepository.findPendingOverlapsForUsers({
			userIds: [users.id(1)],
			...WINDOW,
			excludePostId: -1,
		});

		expect(posts).toHaveLength(0);
	});

	test("excludes the just-booked post even when it overlaps", async () => {
		const { id: postId } = await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});

		const { posts } = await ScrimPostRepository.findPendingOverlapsForUsers({
			userIds: [users.id(1)],
			...WINDOW,
			excludePostId: postId,
		});

		expect(posts).toHaveLength(0);
	});

	test("does not return posts that involve none of the given users", async () => {
		await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(3), isOwner: 1 }],
		});

		const { posts } = await ScrimPostRepository.findPendingOverlapsForUsers({
			userIds: [users.id(1), users.id(2)],
			...WINDOW,
			excludePostId: -1,
		});

		expect(posts).toHaveLength(0);
	});

	test("excludes already-accepted (booked) posts", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: instant(BOOKED_AT),
				users: [{ userId: users.id(1), isOwner: 1 }],
			},
			{
				requests: [
					{
						users: [{ userId: users.id(3), isOwner: 1 }],
						startsAt: instant(BOOKED_AT),
						isAccepted: true,
					},
				],
			},
		);

		const { posts, requestIds } =
			await ScrimPostRepository.findPendingOverlapsForUsers({
				userIds: [users.id(1), users.id(3)],
				...WINDOW,
				excludePostId: -1,
			});

		expect(posts).toHaveLength(0);
		expect(requestIds).toHaveLength(0);
	});

	test("returns pending request ids whose effective time falls in the window", async () => {
		const { id: postId } = await ScrimPostFactory.create(
			{
				startsAt: instant(add(BOOKED_AT, { hours: 3 })),
				users: [{ userId: users.id(3), isOwner: 1 }],
			},
			{
				requests: [
					{
						users: [{ userId: users.id(1), isOwner: 1 }],
						startsAt: instant(BOOKED_AT),
					},
				],
			},
		);
		const post = await ScrimPostRepository.findById(postId);
		const requestId = post!.requests[0]!.id;

		const { posts, requestIds } =
			await ScrimPostRepository.findPendingOverlapsForUsers({
				userIds: [users.id(1)],
				...WINDOW,
				excludePostId: -1,
			});

		expect(posts).toHaveLength(0);
		expect(requestIds).toEqual([requestId]);
	});

	test("does not return pending requests whose effective time is outside the window", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: instant(add(BOOKED_AT, { hours: 3 })),
				users: [{ userId: users.id(3), isOwner: 1 }],
			},
			{
				requests: [
					{
						users: [{ userId: users.id(1), isOwner: 1 }],
						startsAt: instant(add(BOOKED_AT, { hours: 3 })),
					},
				],
			},
		);

		const { requestIds } =
			await ScrimPostRepository.findPendingOverlapsForUsers({
				userIds: [users.id(1)],
				...WINDOW,
				excludePostId: -1,
			});

		expect(requestIds).toHaveLength(0);
	});

	test("returns a post and request that already started but are still listed", async () => {
		const startedAt = sub(new Date(), { minutes: 10 });
		const { id: postId } = await ScrimPostFactory.create(
			{
				startsAt: instant(startedAt),
				users: [{ userId: users.id(1), isOwner: 1 }],
			},
			{ requests: [{ users: [{ userId: users.id(2), isOwner: 1 }] }] },
		);
		const post = await ScrimPostRepository.findById(postId);

		const { posts, requestIds } =
			await ScrimPostRepository.findPendingOverlapsForUsers({
				userIds: [users.id(1), users.id(2)],
				startTime: instant(sub(startedAt, { hours: 1 })),
				endTime: instant(add(startedAt, { hours: 1 })),
				excludePostId: -1,
			});

		expect(posts.map((p) => p.id)).toEqual([postId]);
		expect(requestIds).toEqual([post!.requests[0]!.id]);
	});

	test("does not return a post that is no longer listed", async () => {
		const startedAt = sub(new Date(), {
			hours: SCRIM.LISTED_HOURS_AFTER_START,
			minutes: 10,
		});
		await ScrimPostFactory.create({
			startsAt: instant(startedAt),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});

		const { posts } = await ScrimPostRepository.findPendingOverlapsForUsers({
			userIds: [users.id(1)],
			startTime: instant(sub(startedAt, { hours: 1 })),
			endTime: instant(add(startedAt, { hours: 1 })),
			excludePostId: -1,
		});

		expect(posts).toHaveLength(0);
	});
});

describe("findUserScrims", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	test("passed-over requester does not see the scrim booked between the post and another team", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: instant(BOOKED_AT),
				users: [{ userId: users.id(3), isOwner: 1 }],
			},
			{
				requests: [
					{
						users: [
							{ userId: users.id(1), isOwner: 1 },
							{ userId: users.id(2), isOwner: 0 },
						],
					},
					{
						users: [
							{ userId: users.id(4), isOwner: 1 },
							{ userId: users.id(5), isOwner: 0 },
						],
						isAccepted: true,
					},
				],
			},
		);

		const passedOverRequesterScrims = await ScrimPostRepository.findUserScrims(
			users.id(1),
		);

		expect(passedOverRequesterScrims).toHaveLength(0);
	});

	test("post owner sees the accepted request's side as the opponent", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: instant(BOOKED_AT),
				users: [{ userId: users.id(3), isOwner: 1 }],
			},
			{
				requests: [
					{ users: [{ userId: users.id(1), isOwner: 1 }] },
					{ users: [{ userId: users.id(4), isOwner: 1 }], isAccepted: true },
				],
			},
		);

		const postOwnerScrims = await ScrimPostRepository.findUserScrims(
			users.id(3),
		);

		expect(postOwnerScrims).toHaveLength(1);
		expect(postOwnerScrims[0]!.status).toBe("booked");
	});

	test("lists a booked range scrim whose post window opened before the booked start", async () => {
		const { id } = await createBookedRangeScrim({
			windowOpensInMinutes: -30,
			bookedInMinutes: 45,
		});

		const scrims = await ScrimPostRepository.findUserScrims(users.id(1));

		expect(scrims.map((scrim) => scrim.id)).toContain(id);
	});

	test("reports the booked start of a range scrim, not the start of its window", async () => {
		const { id, bookedAt } = await createBookedRangeScrim({
			windowOpensInMinutes: 30,
			bookedInMinutes: 90,
		});

		const scrims = await ScrimPostRepository.findUserScrims(users.id(2));
		const scrim = scrims.find((candidate) => candidate.id === id);

		expect(scrim?.status).toBe("booked");
		expect(scrim?.startsAt).toEqual(bookedAt);
	});

	test.each([
		{ why: "started half an hour ago", bookedInMinutes: -30, isListed: true },
		{ why: "started three hours ago", bookedInMinutes: -180, isListed: false },
	])("booked scrim that $why", async ({ bookedInMinutes, isListed }) => {
		const { id } = await createBookedRangeScrim({
			windowOpensInMinutes: bookedInMinutes - 30,
			bookedInMinutes,
		});

		const scrims = await ScrimPostRepository.findUserScrims(users.id(2));

		expect(scrims.some((scrim) => scrim.id === id)).toBe(isListed);
	});

	test("lists an unbooked post for as long as its time range is open", async () => {
		const now = new Date();
		const { id } = await ScrimPostFactory.create({
			startsAt: instant(add(now, { hours: -2 })),
			rangeEndsAt: instant(add(now, { hours: 1 })),
			isScheduledForFuture: true,
			users: [{ userId: users.id(1), isOwner: 1 }],
		});

		const scrims = await ScrimPostRepository.findUserScrims(users.id(1));

		expect(scrims.map((scrim) => scrim.id)).toContain(id);
	});

	test("drops a looking now post once its time range has closed", async () => {
		const now = new Date();
		const { id } = await ScrimPostFactory.create({
			startsAt: instant(add(now, { hours: -4 })),
			rangeEndsAt: instant(add(now, { hours: -1 })),
			isScheduledForFuture: false,
			users: [{ userId: users.id(1), isOwner: 1 }],
		});

		const scrims = await ScrimPostRepository.findUserScrims(users.id(1));

		expect(scrims.map((scrim) => scrim.id)).not.toContain(id);
	});

	test.each([
		{
			why: "scheduled post that started without being booked",
			isScheduledForFuture: true,
			rangeEndsInMinutes: null,
			isListed: false,
		},
		{
			why: "scheduled post whose time range is still open",
			isScheduledForFuture: true,
			rangeEndsInMinutes: 30,
			isListed: true,
		},
		{
			why: "looking now post",
			isScheduledForFuture: false,
			rangeEndsInMinutes: null,
			isListed: true,
		},
	])(
		"unbooked $why half an hour ago",
		async ({ isScheduledForFuture, rangeEndsInMinutes, isListed }) => {
			const now = new Date();
			const { id } = await ScrimPostFactory.create({
				startsAt: instant(add(now, { minutes: -30 })),
				rangeEndsAt:
					rangeEndsInMinutes === null
						? null
						: instant(add(now, { minutes: rangeEndsInMinutes })),
				isScheduledForFuture,
				users: [{ userId: users.id(1), isOwner: 1 }],
			});

			const scrims = await ScrimPostRepository.findUserScrims(users.id(1));

			expect(scrims.some((scrim) => scrim.id === id)).toBe(isListed);
		},
	);
});

describe("findById", () => {
	const WINDOW_OPENS_AT = instant(BOOKED_AT).subtract({ hours: 1 });
	const WINDOW_CLOSES_AT = instant(BOOKED_AT).add({ hours: 1 });

	beforeEach(async () => {
		await users.create(2);
	});

	test.each([
		{
			why: "the accepted request's chosen start",
			request: { isAccepted: true, startsAt: instant(BOOKED_AT) },
			expected: {
				startsAt: instant(BOOKED_AT),
				rangeEndsAt: null,
			},
		},
		{
			why: "the window start when the accepted request chose none",
			request: { isAccepted: true, startsAt: undefined },
			expected: { startsAt: WINDOW_OPENS_AT, rangeEndsAt: null },
		},
		{
			why: "the window while no request is accepted",
			request: { isAccepted: false, startsAt: instant(BOOKED_AT) },
			expected: {
				startsAt: WINDOW_OPENS_AT,
				rangeEndsAt: WINDOW_CLOSES_AT,
			},
		},
	])("starts at $why", async ({ request, expected }) => {
		const { id } = await ScrimPostFactory.create(
			{
				startsAt: WINDOW_OPENS_AT,
				rangeEndsAt: WINDOW_CLOSES_AT,
				users: [{ userId: users.id(1), isOwner: 1 }],
			},
			{
				requests: [
					{ ...request, users: [{ userId: users.id(2), isOwner: 1 }] },
				],
			},
		);

		const post = await ScrimPostRepository.findById(id);

		expect(post).toMatchObject(expected);
	});
});

describe("findAcceptedScrimsBetweenTwoTimestamps", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	const startingWithinTheHour = async () => {
		const now = new Date();

		return ScrimPostRepository.findAcceptedScrimsBetweenTwoTimestamps({
			startTime: now.toTemporalInstant(),
			endTime: now.toTemporalInstant().add({ hours: 1 }),
			excludeRecentlyCreated: now.toTemporalInstant().add({ minutes: 1 }),
		});
	};

	test("finds a range scrim booked to start inside the window", async () => {
		const { id } = await createBookedRangeScrim({
			windowOpensInMinutes: -30,
			bookedInMinutes: 45,
		});

		const scrims = await startingWithinTheHour();

		expect(scrims.map((scrim) => scrim.id)).toContain(id);
	});

	test("leaves out a range scrim booked to start after the window", async () => {
		const { id } = await createBookedRangeScrim({
			windowOpensInMinutes: 30,
			bookedInMinutes: 120,
		});

		const scrims = await startingWithinTheHour();

		expect(scrims.map((scrim) => scrim.id)).not.toContain(id);
	});

	// the routine runs on the hour, so an on-the-hour scrim must land in the run an hour before it
	test.each([
		{ why: "exactly an hour ahead", bookedInMinutes: 60, isIncluded: true },
		{ why: "starting right now", bookedInMinutes: 0, isIncluded: false },
	])("window edge: scrim $why", async ({ bookedInMinutes, isIncluded }) => {
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const { id } = await createBookedRangeScrim({
				windowOpensInMinutes: -30,
				bookedInMinutes,
			});

			const scrims = await startingWithinTheHour();

			expect(scrims.map((scrim) => scrim.id).includes(id)).toBe(isIncluded);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("insertRequest", () => {
	beforeEach(async () => {
		await users.create(5);
	});

	const insertTeamRequest = ({
		scrimPostId,
		teamId,
		userId,
	}: {
		scrimPostId: number;
		teamId: number;
		userId: number;
	}) =>
		ScrimPostRepository.insertRequest({
			scrimPostId,
			teamId,
			message: null,
			startsAt: null,
			users: [{ userId, isOwner: 1 }],
		});

	test("throws if the team already has a request for the post", async () => {
		const { id: postId } = await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});
		const team = await TeamFactory.create({ memberUserIds: [users.id(2)] });

		await insertTeamRequest({
			scrimPostId: postId,
			teamId: team.id,
			userId: users.id(2),
		});

		await expect(
			insertTeamRequest({
				scrimPostId: postId,
				teamId: team.id,
				userId: users.id(3),
			}),
		).rejects.toThrowError(DuplicateEntryError);

		const post = await ScrimPostRepository.findById(postId);
		expect(post!.requests).toHaveLength(1);
	});

	test("allows the team to request another post", async () => {
		const { id: postId } = await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});
		const { id: otherPostId } = await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(4), isOwner: 1 }],
		});
		const team = await TeamFactory.create({ memberUserIds: [users.id(2)] });

		await insertTeamRequest({
			scrimPostId: postId,
			teamId: team.id,
			userId: users.id(2),
		});
		await insertTeamRequest({
			scrimPostId: otherPostId,
			teamId: team.id,
			userId: users.id(2),
		});

		const otherPost = await ScrimPostRepository.findById(otherPostId);
		expect(otherPost!.requests).toHaveLength(1);
	});
});

describe("acceptRequest", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	const setupPostWithRequest = async ({
		requestStartsAt,
	}: {
		requestStartsAt?: Date;
	} = {}) => {
		const { id: postId } = await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});
		const team = await TeamFactory.create({ memberUserIds: [users.id(2)] });
		const requestId = await ScrimPostRepository.insertRequest({
			scrimPostId: postId,
			teamId: team.id,
			message: null,
			startsAt: requestStartsAt ? instant(requestStartsAt) : null,
			users: [{ userId: users.id(2), isOwner: 1 }],
		});

		return { postId, requestId };
	};

	const roomOfPost = async (postId: number) => {
		const post = await ScrimPostRepository.findById(postId);
		return db
			.selectFrom("ChatRoom")
			.selectAll()
			.where("id", "=", post!.chatRoomId!)
			.executeTakeFirstOrThrow();
	};

	test("creates a SCRIM chat room expiring a day after the scrim's start time", async () => {
		const { postId, requestId } = await setupPostWithRequest();

		await ScrimPostRepository.acceptRequest(requestId);

		const room = await roomOfPost(postId);
		expect(room.type).toBe("SCRIM");
		expect(room.expiresAt).toEqual(instant(BOOKED_AT).add({ hours: 24 }));
	});

	test("room expiry follows the accepted request's start time when it has one", async () => {
		const requestStartsAt = add(BOOKED_AT, { hours: 5 });
		const { postId, requestId } = await setupPostWithRequest({
			requestStartsAt,
		});

		await ScrimPostRepository.acceptRequest(requestId);

		const room = await roomOfPost(postId);
		expect(room.expiresAt).toEqual(instant(requestStartsAt).add({ hours: 24 }));
	});
});

describe("deleteById", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("deletes the scrim's chat room with the post", async () => {
		const { id: postId } = await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});
		const team = await TeamFactory.create({ memberUserIds: [users.id(2)] });
		const requestId = await ScrimPostRepository.insertRequest({
			scrimPostId: postId,
			teamId: team.id,
			message: null,
			startsAt: null,
			users: [{ userId: users.id(2), isOwner: 1 }],
		});
		await ScrimPostRepository.acceptRequest(requestId);

		await ScrimPostRepository.deleteById(postId);

		const rooms = await db.selectFrom("ChatRoom").selectAll().execute();
		expect(rooms).toHaveLength(0);
	});
});

describe("cancelScrim", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("marks the scrim's chat room inactive", async () => {
		const { id: postId } = await ScrimPostFactory.create({
			startsAt: instant(BOOKED_AT),
			users: [{ userId: users.id(1), isOwner: 1 }],
		});
		const team = await TeamFactory.create({ memberUserIds: [users.id(2)] });
		const requestId = await ScrimPostRepository.insertRequest({
			scrimPostId: postId,
			teamId: team.id,
			message: null,
			startsAt: null,
			users: [{ userId: users.id(2), isOwner: 1 }],
		});
		await ScrimPostRepository.acceptRequest(requestId);

		await withUserId(users.id(1), () =>
			ScrimPostRepository.cancelScrim(postId, "Can't make it"),
		);

		const room = await db
			.selectFrom("ChatRoom")
			.selectAll()
			.executeTakeFirstOrThrow();
		expect(room.inactive).toBe(1);
	});
});

describe("relist", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	const rawPost = (id: number) =>
		db
			.selectFrom("ScrimPost")
			.selectAll()
			.where("id", "=", id)
			.executeTakeFirstOrThrow();

	const visibilityRows = (scrimPostId: number) =>
		db
			.selectFrom("ContentVisibility")
			.select([
				"visibleFrom",
				"associationId",
				"plusTier",
				"friendsOfUserId",
				"isPublic",
			])
			.where("scrimPostId", "=", scrimPostId)
			.orderBy("id", "asc")
			.execute();

	test("copies the post's fields, users and visibility to a new open post", async () => {
		const team = await TeamFactory.create({ memberUserIds: [users.id(1)] });
		const association = await AssociationFactory.create({
			userId: users.id(1),
		});
		const { id: postId } = await ScrimPostFactory.create(
			{
				startsAt: instant(BOOKED_AT),
				teamId: team.id,
				text: "Looking for a scrim",
				maxDiv: 1,
				minDiv: 5,
				maps: "SZ",
				managedByAnyone: true,
				isScheduledForFuture: true,
				visibility: {
					forAssociation: association.id,
					notFoundInstructions: [
						{ at: instant(sub(BOOKED_AT, { hours: 2 })), forAssociation: null },
					],
				},
				users: [
					{ userId: users.id(1), isOwner: 1 },
					{ userId: users.id(2), isOwner: 0 },
				],
			},
			{
				requests: [
					{ users: [{ userId: users.id(3), isOwner: 1 }], isAccepted: true },
				],
				canceledByUserId: users.id(3),
			},
		);

		const newPostId = await ScrimPostRepository.relist(postId);

		const original = await rawPost(postId);
		const relisted = await rawPost(newPostId!);
		expect(relisted).toMatchObject({
			startsAt: original.startsAt,
			rangeEndsAt: null,
			teamId: team.id,
			text: "Looking for a scrim",
			maxDiv: 1,
			minDiv: 5,
			maps: "SZ",
			managedByAnyone: 1,
			isScheduledForFuture: 1,
			chatRoomId: null,
			canceledAt: null,
		});
		expect(original.canceledAt).not.toBeNull();

		const newPost = await ScrimPostRepository.findById(newPostId!);
		expect(newPost?.requests).toEqual([]);
		expect(newPost?.users.map(({ id, isOwner }) => ({ id, isOwner }))).toEqual([
			{ id: users.id(1), isOwner: true },
			{ id: users.id(2), isOwner: false },
		]);
		expect(await visibilityRows(newPostId!)).toEqual(
			await visibilityRows(postId),
		);
	});

	test("cuts a flexible post that already opened to the starts still ahead", async () => {
		const { id: postId } = await createBookedRangeScrim({
			windowOpensInMinutes: -60,
			bookedInMinutes: 30,
		});

		const newPostId = await ScrimPostRepository.relist(postId);

		const original = await rawPost(postId);
		const relisted = await rawPost(newPostId!);
		expect(relisted.startsAt.epochMilliseconds).toBeGreaterThanOrEqual(
			Date.now(),
		);
		expect(relisted.startsAt.epochMilliseconds).toBeLessThanOrEqual(
			add(new Date(), { minutes: 30 }).getTime(),
		);
		expect(relisted.rangeEndsAt).toEqual(original.rangeEndsAt);
	});
});

describe("findAllRelevant visibility", () => {
	const ownerId = () => users.id(1);
	const viewerId = () => users.id(2);

	const past = () => instant(sub(new Date(), { hours: 1 }));
	const future = () => instant(add(new Date(), { hours: 1 }));

	beforeEach(async () => {
		await users.create(2);
	});

	test.each<{
		why: string;
		visibility: (associationId: number) => AssociationVisibility | null;
		viewer?: { isMember?: boolean; plusTier?: number; isFriend?: boolean };
		isLoggedOut?: boolean;
		expected: boolean;
	}>([
		{ why: "public", visibility: () => null, expected: true },
		{
			why: "public when logged out",
			visibility: () => null,
			isLoggedOut: true,
			expected: true,
		},
		{
			why: "association, not a member",
			visibility: (id) => ({ forAssociation: id }),
			expected: false,
		},
		{
			why: "association, a member",
			visibility: (id) => ({ forAssociation: id }),
			viewer: { isMember: true },
			expected: true,
		},
		{
			why: "+2 for a +1 member",
			visibility: () => ({ forAssociation: "+2" }),
			viewer: { plusTier: 1 },
			expected: true,
		},
		{
			why: "+1 for a +2 member",
			visibility: () => ({ forAssociation: "+1" }),
			viewer: { plusTier: 2 },
			expected: false,
		},
		{
			why: "association later in the schedule, not yet",
			visibility: (id) => ({
				forAssociation: "+1",
				notFoundInstructions: [{ at: future(), forAssociation: id }],
			}),
			viewer: { isMember: true },
			expected: false,
		},
		{
			why: "association later in the schedule, already",
			visibility: (id) => ({
				forAssociation: "+1",
				notFoundInstructions: [{ at: past(), forAssociation: id }],
			}),
			viewer: { isMember: true },
			expected: true,
		},
		{
			why: "has become public, logged out",
			visibility: () => ({
				forAssociation: "+1",
				notFoundInstructions: [{ at: past(), forAssociation: null }],
			}),
			isLoggedOut: true,
			expected: true,
		},
		{
			why: "friends, a friend",
			visibility: () => ({ forAssociation: "FRIENDS" }),
			viewer: { isFriend: true },
			expected: true,
		},
		{
			why: "friends, not a friend",
			visibility: () => ({ forAssociation: "FRIENDS" }),
			expected: false,
		},
		{
			why: "friends, logged out",
			visibility: () => ({ forAssociation: "FRIENDS" }),
			isLoggedOut: true,
			expected: false,
		},
	])("$why", async ({ visibility, viewer, isLoggedOut, expected }) => {
		const association = await AssociationFactory.create(
			{ userId: ownerId() },
			{ memberUserIds: viewer?.isMember ? [viewerId()] : [] },
		);
		if (viewer?.plusTier) {
			await UserFactory.grant(viewerId(), { plusTier: viewer.plusTier });
		}
		if (viewer?.isFriend) {
			await FriendshipFactory.create({
				userOneId: Math.min(ownerId(), viewerId()),
				userTwoId: Math.max(ownerId(), viewerId()),
			});
		}

		const { id } = await ScrimPostFactory.create({
			users: [{ userId: ownerId(), isOwner: 1 }],
			startsAt: future(),
			visibility: visibility(association.id),
		});

		const posts = await (isLoggedOut
			? withNoUser(() => ScrimPostRepository.findAllRelevant())
			: withUserId(viewerId(), () => ScrimPostRepository.findAllRelevant()));

		expect(posts.some((post) => post.id === id)).toBe(expected);
	});

	test("the owner always sees their own post", async () => {
		const association = await AssociationFactory.create({ userId: viewerId() });
		const { id } = await ScrimPostFactory.create({
			users: [{ userId: ownerId(), isOwner: 1 }],
			startsAt: future(),
			visibility: { forAssociation: association.id },
		});

		const posts = await withUserId(ownerId(), () =>
			ScrimPostRepository.findAllRelevant(),
		);

		expect(posts.map((post) => post.id)).toEqual([id]);
	});

	test.each([
		{ why: "public", visibility: null, isPrivate: false },
		{
			why: "friends only",
			visibility: { forAssociation: "FRIENDS" as const },
			isPrivate: true,
		},
	])(
		"marks $why posts private: $isPrivate",
		async ({ visibility, isPrivate }) => {
			await ScrimPostFactory.create({
				users: [{ userId: ownerId(), isOwner: 1 }],
				startsAt: future(),
				visibility,
			});

			const [post] = await withUserId(ownerId(), () =>
				ScrimPostRepository.findAllRelevant(),
			);

			expect(post.isPrivate).toBe(isPrivate);
		},
	);
});

describe("findAllRelevant", () => {
	const ownerId = () => users.id(1);

	beforeEach(async () => {
		await users.create(2);
	});

	const listedIds = async () =>
		(
			await withUserId(ownerId(), () => ScrimPostRepository.findAllRelevant())
		).map((post) => post.id);

	test.each([
		{
			why: "booked inside the listed hours, window opened before them",
			windowOpensInMinutes: -200,
			bookedInMinutes: -80,
			expected: true,
		},
		{
			why: "booked before the listed hours",
			windowOpensInMinutes: -250,
			bookedInMinutes: -190,
			expected: false,
		},
	])(
		"lists a booked range scrim by its booked start: $why",
		async ({ windowOpensInMinutes, bookedInMinutes, expected }) => {
			const { id } = await createBookedRangeScrim({
				windowOpensInMinutes,
				bookedInMinutes,
			});

			expect((await listedIds()).includes(id)).toBe(expected);
		},
	);

	test("lists a plain booked scrim that started inside the listed hours", async () => {
		const { id } = await ScrimPostFactory.create(
			{
				startsAt: instant(sub(new Date(), { minutes: 10 })),
				users: [{ userId: ownerId(), isOwner: 1 }],
			},
			{
				requests: [
					{ users: [{ userId: users.id(2), isOwner: 1 }], isAccepted: true },
				],
			},
		);

		expect(await listedIds()).toContain(id);
	});

	test("drops an unbooked range post once its window opened before the listed hours", async () => {
		const { id } = await ScrimPostFactory.create({
			startsAt: instant(
				sub(new Date(), { hours: SCRIM.LISTED_HOURS_AFTER_START, minutes: 10 }),
			),
			rangeEndsAt: instant(add(new Date(), { minutes: 30 })),
			users: [{ userId: ownerId(), isOwner: 1 }],
		});

		expect(await listedIds()).not.toContain(id);
	});
});

describe("findAllOpenStartingBefore", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	const ownerId = () => users.id(1);
	const viewerId = () => users.id(2);

	const postStartingIn = (
		minutes: number,
		overrides: Partial<Parameters<typeof ScrimPostFactory.create>[0]> = {},
	) =>
		ScrimPostFactory.create({
			startsAt: instant(add(new Date(), { minutes })),
			users: [{ userId: ownerId(), isOwner: 1 }],
			...overrides,
		});

	const openIds = async () =>
		(
			await ScrimPostRepository.findAllOpenStartingBefore({
				userId: viewerId(),
				startsBefore: instant(add(new Date(), { hours: 1 })),
				limit: 10,
			})
		).map((post) => post.id);

	test("lists looking now posts and ones starting within the window, soonest first", async () => {
		const soon = await postStartingIn(30, { isScheduledForFuture: true });
		const lookingNow = await postStartingIn(-60);
		await postStartingIn(120, { isScheduledForFuture: true });

		expect(await openIds()).toEqual([lookingNow.id, soon.id]);
	});

	test("lists a scheduled post that started only while its time range is open", async () => {
		const rangeOpen = await postStartingIn(-30, {
			isScheduledForFuture: true,
			rangeEndsAt: instant(add(new Date(), { minutes: 30 })),
		});
		await postStartingIn(-30, { isScheduledForFuture: true });

		expect(await openIds()).toEqual([rangeOpen.id]);
	});

	test("leaves out booked posts and the user's own", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: instant(new Date()),
				users: [{ userId: ownerId(), isOwner: 1 }],
			},
			{
				requests: [
					{ users: [{ userId: users.id(3), isOwner: 1 }], isAccepted: true },
				],
			},
		);
		await ScrimPostFactory.create({
			startsAt: instant(new Date()),
			users: [{ userId: viewerId(), isOwner: 1 }],
		});

		expect(await openIds()).toEqual([]);
	});

	test("leaves out canceled posts and ones the user may not see", async () => {
		await ScrimPostFactory.create(
			{
				startsAt: instant(new Date()),
				users: [{ userId: ownerId(), isOwner: 1 }],
			},
			{ canceledByUserId: ownerId() },
		);
		const association = await AssociationFactory.create({ userId: ownerId() });
		await postStartingIn(0, {
			visibility: { forAssociation: association.id },
		});

		expect(await openIds()).toEqual([]);
	});

	test("stands the owner in for a pickup without a team", async () => {
		await postStartingIn(0);

		const [post] = await ScrimPostRepository.findAllOpenStartingBefore({
			userId: viewerId(),
			startsBefore: instant(add(new Date(), { hours: 1 })),
			limit: 10,
		});

		expect(post.team).toBeNull();
		expect(post.owner.id).toBe(ownerId());
	});
});
