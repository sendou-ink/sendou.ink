import { beforeEach, describe, expect, test } from "vitest";
import * as FriendRequestFactory from "~/db/seed/factories/FriendRequestFactory";
import * as FriendshipFactory from "~/db/seed/factories/FriendshipFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
	readQuery,
} from "~/utils/Test";
import * as FriendRepository from "../FriendRepository.server";
import * as mutations from "./friends-mutations";
import * as queries from "./friends-queries";

const users = UserFactory.pool();
const viewerId = () => users.id(1);
const targetId = () => users.id(2);

const requestBetween = (senderId: number, receiverId: number) =>
	FriendRepository.findFriendRequestBetween({ senderId, receiverId });

const friendshipOf = (userOneId: number, userTwoId: number) =>
	FriendRepository.findFriendship({ userOneId, userTwoId });

beforeEach(async () => {
	await users.create(2);
});

describe("sendFriendRequestForm", () => {
	test("sends a request to a user", async () => {
		const result = (await callMutation(
			() => mutations.sendFriendRequestForm({ userId: targetId() }),
			{ user: viewerId() },
		)) as { fieldErrors?: Record<string, string> } | undefined;

		expect(result?.fieldErrors).toBeUndefined();
		expect(await requestBetween(viewerId(), targetId())).toBeDefined();
	});

	test("rejects a request to a placeholder player", async () => {
		const placeholder = await UserFactory.createPlaceholder();

		const result = (await callMutation(
			() => mutations.sendFriendRequestForm({ userId: placeholder.id }),
			{ user: viewerId() },
		)) as { fieldErrors: Record<string, string> };

		expect(result.fieldErrors.userId).toBe("forms:errors.userNotFound");
		expect(await requestBetween(viewerId(), placeholder.id)).toBeUndefined();
	});

	test("rejects a request to oneself", async () => {
		const result = (await callMutation(
			() => mutations.sendFriendRequestForm({ userId: viewerId() }),
			{ user: viewerId() },
		)) as { fieldErrors: Record<string, string> };

		expect(result.fieldErrors.userId).toBe("forms:errors.cannotFriendSelf");
	});
});

describe("sendFriendRequest", () => {
	test("sends the user a request", async () => {
		const sent = await callMutation(
			() => mutations.sendFriendRequest(targetId()),
			{ user: viewerId() },
		);

		expect(sent).toBe(true);
		expect(await requestBetween(viewerId(), targetId())).toBeDefined();
	});

	test("answers with an error toast for a placeholder player", async () => {
		const placeholder = await UserFactory.createPlaceholder();

		const response = await callMutationAnswer(
			() => mutations.sendFriendRequest(placeholder.id),
			{ user: viewerId() },
		);

		assertResponseErrored(response, "forms:errors.userNotFound");
	});
});

describe("cancelFriendRequest", () => {
	test("takes back the viewer's request", async () => {
		const request = await FriendRequestFactory.create({
			senderId: viewerId(),
			receiverId: targetId(),
		});

		await callMutation(() => mutations.cancelFriendRequest(request.id), {
			user: viewerId(),
		});

		expect(await requestBetween(viewerId(), targetId())).toBeUndefined();
	});

	test("leaves a request someone else sent alone", async () => {
		const request = await FriendRequestFactory.create({
			senderId: targetId(),
			receiverId: viewerId(),
		});

		await callMutation(() => mutations.cancelFriendRequest(request.id), {
			user: viewerId(),
		});

		expect(await requestBetween(targetId(), viewerId())).toBeDefined();
	});
});

describe("acceptFriendRequest", () => {
	test("makes the two friends", async () => {
		const request = await FriendRequestFactory.create({
			senderId: targetId(),
			receiverId: viewerId(),
		});

		await callMutation(() => mutations.acceptFriendRequest(request.id), {
			user: viewerId(),
		});

		expect(await friendshipOf(viewerId(), targetId())).toBeDefined();
	});

	test("does nothing with a request sent to someone else", async () => {
		const request = await FriendRequestFactory.create({
			senderId: targetId(),
			receiverId: viewerId(),
		});

		await callMutation(() => mutations.acceptFriendRequest(request.id), {
			user: targetId(),
		});

		expect(await friendshipOf(viewerId(), targetId())).toBeUndefined();
	});
});

describe("declineFriendRequest", () => {
	test("deletes the request without making the two friends", async () => {
		const request = await FriendRequestFactory.create({
			senderId: targetId(),
			receiverId: viewerId(),
		});

		await callMutation(() => mutations.declineFriendRequest(request.id), {
			user: viewerId(),
		});

		expect(await requestBetween(targetId(), viewerId())).toBeUndefined();
		expect(await friendshipOf(viewerId(), targetId())).toBeUndefined();
	});
});

describe("setFriendPinned & deleteFriend", () => {
	const viewersFriends = async () =>
		(await readQuery(() => queries.friendsPage(), { user: viewerId() }))
			.friends;

	test("pins a friend, then ends the friendship", async () => {
		await FriendshipFactory.create({
			userOneId: viewerId(),
			userTwoId: targetId(),
		});
		const [friend] = await viewersFriends();

		await callMutation(
			() =>
				mutations.setFriendPinned({
					friendshipId: friend.friendshipId,
					isPinned: true,
				}),
			{ user: viewerId() },
		);
		expect((await viewersFriends())[0].isPinned).toBe(true);

		await callMutation(() => mutations.deleteFriend(friend.friendshipId), {
			user: viewerId(),
		});
		expect(await viewersFriends()).toEqual([]);
	});
});
