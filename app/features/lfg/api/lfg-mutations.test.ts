import { beforeEach, describe, expect, test } from "vitest";
import * as LFGPostFactory from "~/db/seed/factories/LFGPostFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { Tables } from "~/db/tables";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
	withNoUser,
	withUserId,
} from "~/utils/Test";
import * as LFGRepository from "../LFGRepository.server";
import { LFG } from "../lfg-constants";
import * as mutations from "./lfg-mutations";

const users = UserFactory.pool();

const authorId = () => users.id(1);

const submitPost = ({
	type = "PLAYER_FOR_TEAM",
	plusTierVisibility = null,
	postId,
	teamMemberIds = [],
}: {
	type?: Tables["LFGPost"]["type"];
	plusTierVisibility?: string | null;
	postId?: number;
	teamMemberIds?: number[];
}) =>
	callMutationAnswer(
		() =>
			mutations.savePost({
				...(postId ? { postId } : {}),
				type,
				timezone: "Europe/Helsinki",
				postText: "Looking for a team",
				teamMemberIds: teamMemberIds.map(String),
				plusTierVisibility,
				languages: [],
			}),
		{ user: authorId() },
	);

const ownPosts = () => withUserId(authorId(), LFGRepository.findAllOwn);

const storedVisibility = async () => {
	const [post] = await ownPosts();

	return post.plusTierVisibility;
};

describe("savePost: plus tier visibility", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("a plus member can restrict their post to their own tier", async () => {
		await UserFactory.grant(authorId(), { plusTier: 1 });

		await submitPost({ plusTierVisibility: "1" });

		expect(await storedVisibility()).toBe(1);
	});

	test("a plus member can restrict their post to a lower tier", async () => {
		await UserFactory.grant(authorId(), { plusTier: 1 });

		await submitPost({ plusTierVisibility: "3" });

		expect(await storedVisibility()).toBe(3);
	});

	test("a better tier than the member's own is lowered to their own", async () => {
		await UserFactory.grant(authorId(), { plusTier: 2 });

		await submitPost({ plusTierVisibility: "1" });

		expect(await storedVisibility()).toBe(2);
	});

	test("a non-plus user's post is never restricted", async () => {
		await submitPost({ plusTierVisibility: "1" });

		expect(await storedVisibility()).toBeNull();
	});

	test("a coach post is never restricted", async () => {
		await UserFactory.grant(authorId(), { plusTier: 1 });

		await submitPost({ type: "COACH_FOR_TEAM", plusTierVisibility: "1" });

		expect(await storedVisibility()).toBeNull();
	});

	test.each(["0", "4", "1.5", "abc"])(
		"rejects the malformed visibility %s",
		async (plusTierVisibility) => {
			await UserFactory.grant(authorId(), { plusTier: 1 });

			const answer = await submitPost({ plusTierVisibility });

			expect(answer).toHaveProperty("fieldErrors.plusTierVisibility");
			expect(await ownPosts()).toEqual([]);
		},
	);
});

describe("savePost: post type", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("a second post of the same type is refused with an error toast", async () => {
		await submitPost({ type: "PLAYER_FOR_TEAM" });

		const res = await submitPost({ type: "PLAYER_FOR_TEAM" });

		assertResponseErrored(res as Response, "already have a post of this type");
		expect(await ownPosts()).toHaveLength(1);
	});

	test("a post of another type can be added next to an existing one", async () => {
		await submitPost({ type: "PLAYER_FOR_TEAM" });

		await submitPost({ type: "PLAYER_FOR_COACH" });

		expect(
			(await ownPosts())
				.map((post) => post.type)
				.sort((a, b) => a.localeCompare(b)),
		).toEqual(["PLAYER_FOR_COACH", "PLAYER_FOR_TEAM"]);
	});

	test("editing a post keeps its type whatever type is submitted", async () => {
		const { id: postId } = await LFGPostFactory.create({
			type: "PLAYER_FOR_TEAM",
			authorId: authorId(),
		});
		await LFGPostFactory.create({
			type: "PLAYER_FOR_COACH",
			authorId: authorId(),
		});

		await submitPost({ postId, type: "PLAYER_FOR_COACH" });

		const editedPost = (await ownPosts()).find((post) => post.id === postId);
		expect(editedPost?.type).toBe("PLAYER_FOR_TEAM");
		expect(editedPost?.text).toBe("Looking for a team");
	});
});

describe("savePost: team members shown", () => {
	const teammateId = () => users.id(2);
	const subId = () => users.id(3);
	const outsiderId = () => users.id(4);

	beforeEach(async () => {
		await users.create(4);
		await TeamFactory.create({
			memberUserIds: [authorId(), teammateId(), subId()],
		});
	});

	const storedTeamMemberIds = async () => {
		const [post] = await ownPosts();

		return post.teamMemberIds;
	};

	test("a team post stores the author and the picked teammates", async () => {
		await submitPost({
			type: "TEAM_FOR_PLAYER",
			teamMemberIds: [teammateId()],
		});

		expect(await storedTeamMemberIds()).toEqual([authorId(), teammateId()]);
	});

	test("picked users who are not on the team are left out", async () => {
		await submitPost({
			type: "TEAM_FOR_PLAYER",
			teamMemberIds: [outsiderId(), subId()],
		});

		expect(await storedTeamMemberIds()).toEqual([authorId(), subId()]);
	});

	test("editing a team post replaces the picked teammates", async () => {
		await submitPost({
			type: "TEAM_FOR_SCRIM",
			teamMemberIds: [teammateId(), subId()],
		});
		const [post] = await ownPosts();

		await submitPost({ postId: post.id, teamMemberIds: [teammateId()] });

		expect(await storedTeamMemberIds()).toEqual([authorId(), teammateId()]);
	});

	test("a post that is not a team type stores no members", async () => {
		await submitPost({
			type: "PLAYER_FOR_TEAM",
			teamMemberIds: [teammateId()],
		});

		expect(await storedTeamMemberIds()).toBeNull();
	});
});

describe("deletePost and bumpPost", () => {
	const strangerId = () => users.id(2);

	const createPost = (updatedAt?: Temporal.Instant) =>
		LFGPostFactory.create({
			type: "PLAYER_FOR_TEAM",
			authorId: authorId(),
			...(updatedAt ? { updatedAt } : {}),
		});

	beforeEach(async () => {
		await UserFactory.createAdmin();
		await users.create(2);
	});

	test("the author deletes their post", async () => {
		const { id: postId } = await createPost();

		await callMutation(() => mutations.deletePost(postId), {
			user: authorId(),
		});

		expect(await ownPosts()).toEqual([]);
	});

	test("the author bumps their post", async () => {
		const { id: postId } = await createPost(
			Temporal.Now.instant().subtract({ hours: 24 * 28 }),
		);
		const [before] = await ownPosts();

		await callMutation(() => mutations.bumpPost(postId), { user: authorId() });

		const [bumped] = await ownPosts();
		expect(
			Temporal.Instant.compare(bumped.updatedAt, before.updatedAt),
		).toBeGreaterThan(0);
	});

	test.each([
		{ why: "deleting", mutation: mutations.deletePost },
		{ why: "bumping", mutation: mutations.bumpPost },
	])("rejects another user $why the post", async ({ mutation }) => {
		const { id: postId } = await createPost();
		const [before] = await ownPosts();

		const answer = await callMutationAnswer(() => mutation(postId), {
			user: strangerId(),
		});

		expect((answer as Response).status).toBe(403);
		expect(await ownPosts()).toEqual([before]);
	});
});

describe("free agent mark on the author's user card", () => {
	const cardFreeAgentPostId = async () => {
		const { userCards } = await withNoUser(() =>
			UserCardRepository.findAllByUserIdsCached({ userIds: [authorId()] }),
		);

		return userCards[authorId()]?.freeAgentPostId;
	};

	beforeEach(async () => {
		UserCardRepository.clearUserCardCache();
		await users.create(1);
	});

	test("shows right away after posting", async () => {
		const before = await cardFreeAgentPostId();

		await submitPost({});

		expect(before).toBeNull();
		expect(await cardFreeAgentPostId()).toEqual(expect.any(Number));
	});

	test("is gone right away after deleting the post", async () => {
		const { id: postId } = await LFGPostFactory.create({
			type: "PLAYER_FOR_TEAM",
			authorId: authorId(),
		});
		const before = await cardFreeAgentPostId();

		await callMutation(() => mutations.deletePost(postId), {
			user: authorId(),
		});

		expect(before).toBe(postId);
		expect(await cardFreeAgentPostId()).toBeNull();
	});

	test("is back right away after bumping an expired post", async () => {
		const { id: postId } = await LFGPostFactory.create(
			{ type: "PLAYER_FOR_TEAM", authorId: authorId() },
			{
				updatedAt: Temporal.Now.instant().subtract({
					hours: 24 * (LFG.POST_FRESHNESS_DAYS + 1),
				}),
			},
		);
		const before = await cardFreeAgentPostId();

		await callMutation(() => mutations.bumpPost(postId), { user: authorId() });

		expect(before).toBeNull();
		expect(await cardFreeAgentPostId()).toBe(postId);
	});
});
