import { beforeEach, describe, expect, test } from "vitest";
import * as FriendRequestFactory from "~/db/seed/factories/FriendRequestFactory";
import * as FriendshipFactory from "~/db/seed/factories/FriendshipFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { readQuery } from "~/utils/Test";
import * as queries from "./user-card-friendship-queries";

const users = UserFactory.pool();
const viewerId = () => users.id(1);
const targetId = () => users.id(2);
const mutualFriendId = () => users.id(3);

describe("userCardFriendship", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("is empty without a logged in viewer", async () => {
		await FriendshipFactory.create({
			userOneId: viewerId(),
			userTwoId: targetId(),
		});

		const friendship = await readQuery(() =>
			queries.userCardFriendship(targetId(), true),
		);

		expect(friendship).toEqual({
			isFriend: false,
			sentFriendRequest: false,
			incomingFriendRequestId: null,
			mutualFriends: [],
		});
	});

	test("tells a friend apart", async () => {
		await FriendshipFactory.create({
			userOneId: viewerId(),
			userTwoId: targetId(),
		});

		const friendship = await readQuery(
			() => queries.userCardFriendship(targetId(), false),
			{ user: viewerId() },
		);

		expect(friendship.isFriend).toBe(true);
	});

	test("reports a request the viewer sent", async () => {
		await FriendRequestFactory.create({
			senderId: viewerId(),
			receiverId: targetId(),
		});

		const friendship = await readQuery(
			() => queries.userCardFriendship(targetId(), false),
			{ user: viewerId() },
		);

		expect(friendship).toMatchObject({
			sentFriendRequest: true,
			incomingFriendRequestId: null,
		});
	});

	test("gives the id of a request the user sent to the viewer", async () => {
		const request = await FriendRequestFactory.create({
			senderId: targetId(),
			receiverId: viewerId(),
		});

		const friendship = await readQuery(
			() => queries.userCardFriendship(targetId(), false),
			{ user: viewerId() },
		);

		expect(friendship).toMatchObject({
			sentFriendRequest: false,
			incomingFriendRequestId: request.id,
		});
	});

	test("lists mutual friends only when asked for", async () => {
		await FriendshipFactory.create({
			userOneId: viewerId(),
			userTwoId: mutualFriendId(),
		});
		await FriendshipFactory.create({
			userOneId: targetId(),
			userTwoId: mutualFriendId(),
		});

		const withMutuals = await readQuery(
			() => queries.userCardFriendship(targetId(), true),
			{ user: viewerId() },
		);
		const withoutMutuals = await readQuery(
			() => queries.userCardFriendship(targetId(), false),
			{ user: viewerId() },
		);

		expect(withMutuals.mutualFriends.map((user) => user.id)).toEqual([
			mutualFriendId(),
		]);
		expect(withoutMutuals.mutualFriends).toEqual([]);
	});

	test("rejects a malformed user id", async () => {
		await expect(
			readQuery(() => queries.userCardFriendship(-1, false), {
				user: viewerId(),
			}),
		).rejects.toMatchObject({ status: 400 });
	});
});
