import { add, sub } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as AssociationFactory from "~/db/seed/factories/AssociationFactory";
import * as ScrimPostFactory from "~/db/seed/factories/ScrimPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { db } from "~/db/sql";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { toDBBoolean } from "~/utils/sql";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
	readQuery,
	withUserId,
} from "~/utils/Test";
import * as ScrimPostRepository from "../ScrimPostRepository.server";
import { SCRIMS_CHANNEL } from "../scrims-constants";
import * as mutations from "./scrim-post-mutations";
import * as queries from "./scrim-post-queries";

vi.mock("~/features/chat/ChatSystemMessage.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("~/features/chat/ChatSystemMessage.server")
	>()),
	send: vi.fn(),
}));

const requestsForPost = async (scrimPostId: number) =>
	(await ScrimPostRepository.findById(scrimPostId))?.requests;

describe("createPost", () => {
	const pickupMembers = UserFactory.pool();

	const newPost = (
		overrides: Partial<Parameters<typeof mutations.createPost>[0]> = {},
	): Parameters<typeof mutations.createPost>[0] => ({
		at: Temporal.Now.instant(),
		rangeEnd: null,
		baseVisibility: "PUBLIC",
		divs: [null, null],
		from: {
			mode: "PICKUP",
			users: pickupMembers.ids(),
		},
		managedByAnyone: false,
		postText: "Test",
		notFoundVisibility: {
			forAssociation: "PUBLIC",
		},
		maps: "NO_PREFERENCE",
		mapsTournamentId: null,
		...overrides,
	});

	beforeEach(async () => {
		await UserFactory.createRegular();
		await pickupMembers.create(3);
	});

	test("refuses limiting the post to an association the author is not in", async () => {
		const association = await AssociationFactory.create({
			userId: pickupMembers.id(1),
		});

		await expect(
			callMutation(
				() => mutations.createPost(newPost({ baseVisibility: association.id })),
				{ user: "regular" },
			),
		).rejects.toBeTruthy();
	});

	test("refuses the map pool of someone else's draft tournament", async () => {
		const draft = await TournamentFactory.create({
			authorId: pickupMembers.id(1),
			isDraft: true,
		});

		await expect(
			callMutation(
				() =>
					mutations.createPost(
						newPost({ maps: "TOURNAMENT", mapsTournamentId: draft.id }),
					),
				{ user: "regular" },
			),
		).rejects.toMatchObject({ status: 404 });

		const { posts } = await readQuery(() => queries.scrimPosts(null));

		expect(posts.neutral).toHaveLength(0);
	});

	test("a post made for now is not scheduled for the future", async () => {
		const response = await callMutation(
			() => mutations.createPost(newPost({ at: Temporal.Now.instant() })),
			{ user: "regular" },
		);

		expect((response as unknown as Response).status).toBe(302);

		const { posts } = await readQuery(() => queries.scrimPosts(null));

		expect(posts.neutral).toHaveLength(1);
		expect(posts.neutral[0]!.isScheduledForFuture).toBe(false);
	});

	test("a post made for later is scheduled for the future", async () => {
		await callMutation(
			() =>
				mutations.createPost(
					newPost({ at: Temporal.Now.instant().add({ hours: 12 }) }),
				),
			{ user: "regular" },
		);

		const { posts } = await readQuery(() => queries.scrimPosts(null));

		expect(posts.neutral).toHaveLength(1);
		expect(posts.neutral[0]!.isScheduledForFuture).toBe(true);
	});

	test("refuses a post starting too long ago to be listed", async () => {
		const response = await callMutation(
			() =>
				mutations.createPost(
					newPost({ at: Temporal.Now.instant().subtract({ hours: 7 }) }),
				),
			{ user: "regular" },
		);

		expect(response).toMatchObject({
			fieldErrors: { at: "forms:errors.dateInPast" },
		});

		const { posts } = await readQuery(() => queries.scrimPosts(null), {
			user: "regular",
		});

		expect(posts.owned).toHaveLength(0);
	});

	test("a post made as a pick-up saves the roster for reuse", async () => {
		await callMutation(() => mutations.createPost(newPost()), {
			user: "regular",
		});

		const { recentPickupRosters } = await readQuery(
			() => queries.scrimPostForm(),
			{ user: "regular" },
		);

		expect(recentPickupRosters).toHaveLength(1);
		expect(recentPickupRosters[0]!.users.map((user) => user.id)).toEqual(
			pickupMembers.ids().sort((a, b) => a - b),
		);
	});
});

describe("requestScrim", () => {
	test("doesn't add a user who opted out of non-friend pickups (parity with post creation)", async () => {
		// attacker who sends the request (the built-in "regular" test user)
		await UserFactory.createRegular();

		// victim who explicitly opted out of being added to pickups by non-friends
		const victim = await UserFactory.create(null, {
			preferences: { disallowScrimPickupsFromUntrusted: true },
		});
		const [filler1, filler2] = await UserFactory.createMany(2);

		// some other team's public post to request against
		const [postOwner] = await UserFactory.createMany(1);
		const post = await ScrimPostFactory.create({
			users: [{ userId: postOwner.id, isOwner: 1 }],
		});

		const response = await callMutation(
			() =>
				mutations.requestScrim({
					scrimPostId: post.id,
					from: {
						mode: "PICKUP",
						users: [victim.id, filler1.id, filler2.id],
					},
					message: null,
					at: null,
				}),
			{ user: "regular" },
		);

		// post creation rejects this via validatePickupFriends; the request path must too
		expect(response).toMatchObject({
			fieldErrors: { from: expect.any(String) },
		});
		expect(await requestsForPost(post.id)).toHaveLength(0);
	});

	test("doesn't store a requester-chosen time for a post without a flexible time range", async () => {
		const postStartsAt = add(new Date(), { days: 1 });
		const postOwner = await UserFactory.createRegular();
		const postMembers = await UserFactory.createMany(3);
		await UserFactory.createAdmin();
		const requesterPickupUserIds = (await UserFactory.createMany(3)).map(
			(user) => user.id,
		);
		const post = await ScrimPostFactory.create({
			startsAt: dateToDatabaseTimestamp(postStartsAt),
			users: [
				{ userId: postOwner.id, isOwner: toDBBoolean(true) },
				...postMembers.map((member) => ({
					userId: member.id,
					isOwner: toDBBoolean(false),
				})),
			],
		});

		await callMutation(
			() =>
				mutations.requestScrim({
					scrimPostId: post.id,
					from: { mode: "PICKUP", users: requesterPickupUserIds },
					message: null,
					at: add(postStartsAt, { hours: 5 }).toISOString(),
				}),
			{ user: "admin" },
		);

		const request = await db
			.selectFrom("ScrimPostRequest")
			.selectAll()
			.executeTakeFirstOrThrow();

		expect(request.startsAt).toBeNull();
	});

	test("refreshes the posts when the picked time is not available anymore", async () => {
		const [postOwner, requester, ...pickup] = await UserFactory.createMany(5);
		const startsAt = add(new Date(), { days: 1 });
		const post = await ScrimPostFactory.create({
			startsAt: dateToDatabaseTimestamp(startsAt),
			rangeEndsAt: dateToDatabaseTimestamp(add(startsAt, { hours: 2 })),
			users: [{ userId: postOwner.id, isOwner: 1 }],
		});

		const revalidated = await callMutation(
			async () => {
				const answer = await mutations.requestScrim({
					scrimPostId: post.id,
					from: { mode: "PICKUP", users: pickup.map((user) => user.id) },
					message: null,
					at: add(startsAt, { hours: 5 }).toISOString(),
				});

				return (answer as unknown as Response).headers.get("X-Revalidate");
			},
			{ user: requester.id },
		);

		expect(revalidated).toBe(queries.scrimPosts.key);
	});

	describe("as someone already part of the scrim", () => {
		const users = UserFactory.pool();
		const postOwnerId = () => users.id(1);
		const requesterId = () => users.id(2);
		const pickupUserIds = () => users.ids().slice(2);

		let scrimPostId: number;

		beforeEach(async () => {
			await users.create(5);
			const post = await ScrimPostFactory.create({
				users: [{ userId: postOwnerId(), isOwner: 1 }],
			});
			scrimPostId = post.id;
		});

		const request = (user: number) =>
			callMutationAnswer(
				() =>
					mutations.requestScrim({
						scrimPostId,
						from: { mode: "PICKUP", users: pickupUserIds() },
						message: null,
						at: null,
					}),
				{ user },
			);

		test("refuses a second request of the same user", async () => {
			await request(requesterId());

			assertResponseErrored(
				await request(requesterId()),
				"You are already part of this scrim",
			);
			expect(await requestsForPost(scrimPostId)).toHaveLength(1);
		});

		test("refuses a request to one's own post", async () => {
			assertResponseErrored(
				await request(postOwnerId()),
				"You are already part of this scrim",
			);
			expect(await requestsForPost(scrimPostId)).toHaveLength(0);
		});
	});
});

describe("deletePost", () => {
	test("refreshes the scrims list", async () => {
		const [postOwner] = await UserFactory.createMany(1);
		const post = await ScrimPostFactory.create({
			users: [{ userId: postOwner.id, isOwner: 1 }],
		});
		vi.mocked(ChatSystemMessage.send).mockClear();

		await callMutation(() => mutations.deletePost(post.id), {
			user: postOwner.id,
		});

		expect(ChatSystemMessage.send).toHaveBeenCalledWith({
			channel: SCRIMS_CHANNEL,
		});
	});
});

describe("acceptRequest", () => {
	const users = UserFactory.pool();
	const postOwnerId = () => users.id(1);
	const requesterId = () => users.id(2);
	const otherTeamOwnerId = () => users.id(3);

	const minutesAgo = (minutes: number) =>
		dateToDatabaseTimestamp(sub(new Date(), { minutes }));

	const acceptFirstRequest = async (scrimPostId: number) => {
		const [request] = (await requestsForPost(scrimPostId)) ?? [];
		await callMutation(() => mutations.acceptRequest(request!.id), {
			user: postOwnerId(),
		});
	};

	beforeEach(async () => {
		await users.create(3);
	});

	test("deletes the booked requester's own 'looking now' post", async () => {
		const post = await ScrimPostFactory.create(
			{
				startsAt: minutesAgo(5),
				users: [{ userId: postOwnerId(), isOwner: 1 }],
			},
			{ requests: [{ users: [{ userId: requesterId(), isOwner: 1 }] }] },
		);
		const requesterPost = await ScrimPostFactory.create({
			startsAt: minutesAgo(5),
			users: [{ userId: requesterId(), isOwner: 1 }],
		});

		await acceptFirstRequest(post.id);

		const listedToOthers = await withUserId(otherTeamOwnerId(), () =>
			ScrimPostRepository.findAllRelevant(),
		);
		expect(listedToOthers.map((listed) => listed.id)).not.toContain(
			requesterPost.id,
		);
	});

	test("withdraws the booked requester's requests to other 'looking now' posts", async () => {
		const post = await ScrimPostFactory.create(
			{
				startsAt: minutesAgo(5),
				users: [{ userId: postOwnerId(), isOwner: 1 }],
			},
			{ requests: [{ users: [{ userId: requesterId(), isOwner: 1 }] }] },
		);
		const otherPost = await ScrimPostFactory.create(
			{
				startsAt: minutesAgo(3),
				users: [{ userId: otherTeamOwnerId(), isOwner: 1 }],
			},
			{ requests: [{ users: [{ userId: requesterId(), isOwner: 1 }] }] },
		);

		await acceptFirstRequest(post.id);

		expect(await requestsForPost(otherPost.id)).toHaveLength(0);
	});
});
