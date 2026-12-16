import { add } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as ScrimPostFactory from "~/db/seed/factories/ScrimPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { notify } from "~/features/notifications/core/notify.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { callMutation, withUserId } from "~/utils/Test";
import * as ScrimMapListRepository from "../ScrimMapListRepository.server";
import * as ScrimMapRepository from "../ScrimMapRepository.server";
import * as ScrimPostRepository from "../ScrimPostRepository.server";
import { SCRIMS_CHANNEL } from "../scrims-constants";
import * as mutations from "./scrim-match-mutations";

vi.mock("~/features/chat/ChatSystemMessage.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("~/features/chat/ChatSystemMessage.server")
	>()),
	send: vi.fn(),
}));

vi.mock("~/features/notifications/core/notify.server", () => ({
	notify: vi.fn(),
}));

const users = UserFactory.pool();

const posterId = () => users.id(1);
const posterTeammateId = () => users.id(2);
const requesterId = () => users.id(3);

describe("cancelScrim", () => {
	beforeEach(async () => {
		await users.create(3);
		vi.mocked(notify).mockClear();
		vi.mocked(ChatSystemMessage.send).mockClear();
	});

	const createBookedScrim = () =>
		ScrimPostFactory.create(
			{
				startsAt: dateToDatabaseTimestamp(add(new Date(), { hours: 4 })),
				text: "Looking for a scrim",
				users: [
					{ userId: posterId(), isOwner: 1 },
					{ userId: posterTeammateId(), isOwner: 0 },
				],
			},
			{
				requests: [
					{ users: [{ userId: requesterId(), isOwner: 1 }], isAccepted: true },
				],
			},
		);

	const cancelAs = (userId: number, scrimPostId: number) =>
		callMutation(
			() => mutations.cancelScrim({ scrimPostId, reason: "Can't make it" }),
			{ user: userId },
		);

	const postsOf = (userId: number) =>
		withUserId(userId, () => ScrimPostRepository.findAllRelevant());

	test("the requesting team canceling lists the post again, notifying the posting team", async () => {
		const post = await createBookedScrim();

		await cancelAs(requesterId(), post.id);

		const posts = await postsOf(posterId());
		const relisted = posts.find((p) => p.id !== post.id);
		expect(relisted).toMatchObject({
			text: "Looking for a scrim",
			requests: [],
			canceled: null,
		});
		expect(posts.find((p) => p.id === post.id)?.canceled).not.toBeNull();
		expect(vi.mocked(notify)).toHaveBeenCalledWith({
			userIds: [posterId(), posterTeammateId()],
			notification: { type: "SCRIM_RELISTED", meta: { id: relisted!.id } },
		});
		expect(vi.mocked(ChatSystemMessage.send)).toHaveBeenCalledWith({
			channel: SCRIMS_CHANNEL,
		});
	});

	test("the posting team canceling doesn't list the post again", async () => {
		const post = await createBookedScrim();

		await cancelAs(posterId(), post.id);

		const posts = await postsOf(posterId());
		expect(posts.map((p) => p.id)).toEqual([post.id]);
		expect(vi.mocked(notify)).not.toHaveBeenCalledWith(
			expect.objectContaining({
				notification: expect.objectContaining({ type: "SCRIM_RELISTED" }),
			}),
		);
	});
});

describe("submitMapList", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("refuses the map pool of someone else's draft tournament", async () => {
		const draft = await TournamentFactory.create({
			authorId: posterTeammateId(),
			isDraft: true,
		});
		const post = await ScrimPostFactory.create(
			{
				startsAt: dateToDatabaseTimestamp(add(new Date(), { hours: 4 })),
				users: [{ userId: posterId(), isOwner: 1 }],
			},
			{
				requests: [
					{ users: [{ userId: requesterId(), isOwner: 1 }], isAccepted: true },
				],
			},
		);

		await expect(
			callMutation(
				() =>
					mutations.submitMapList({
						scrimPostId: post.id,
						source: "TOURNAMENT",
						tournamentId: draft.id,
					}),
				{ user: posterId() },
			),
		).rejects.toMatchObject({ status: 404 });
		expect(
			await ScrimMapListRepository.findMapListsByScrimPostId(post.id),
		).toEqual([]);
	});
});

const mapsOf = (scrimPostId: number) =>
	ScrimMapRepository.findMapsByScrimPostId(scrimPostId);

const createScrimWithMapsReported = async (
	winners: Array<"ALPHA" | "BRAVO">,
) => {
	const pool = {
		source: "POOL" as const,
		serializedPool: MapPool.SZ.serialized,
	};
	const post = await ScrimPostFactory.create(
		{ users: [{ userId: posterId(), isOwner: 1 }] },
		{
			requests: [
				{ users: [{ userId: requesterId(), isOwner: 1 }], isAccepted: true },
			],
			mapLists: [
				{ ...pool, side: "ALPHA" },
				{ ...pool, side: "BRAVO" },
			],
		},
	);

	for (const winnerSide of winners) {
		const current = (await mapsOf(post.id)).find(
			(map) => map.reportedAt === null,
		)!;
		await callMutation(
			() =>
				mutations.reportMap({
					scrimPostId: post.id,
					mapId: current.id,
					winnerSide,
				}),
			{ user: posterId() },
		);
	}

	return post.id;
};

describe("undoMap", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("changes nothing for a map that is no longer the latest reported one", async () => {
		const scrimPostId = await createScrimWithMapsReported(["ALPHA", "BRAVO"]);
		const latestId = (await mapsOf(scrimPostId))[1]!.id;

		await callMutation(
			() => mutations.undoMap({ scrimPostId, mapId: latestId }),
			{ user: posterId() },
		);
		await callMutation(
			() => mutations.undoMap({ scrimPostId, mapId: latestId }),
			{ user: requesterId() },
		);

		expect((await mapsOf(scrimPostId)).map((map) => map.winnerSide)).toEqual([
			"ALPHA",
			null,
		]);
	});
});

describe("replayMap", () => {
	beforeEach(async () => {
		await users.create(3);
	});

	test("changes nothing onto a map that is no longer the current one", async () => {
		const scrimPostId = await createScrimWithMapsReported(["ALPHA"]);
		const staleCurrentId = (await mapsOf(scrimPostId))[1]!.id;
		await callMutation(
			() =>
				mutations.reportMap({
					scrimPostId,
					mapId: staleCurrentId,
					winnerSide: "BRAVO",
				}),
			{ user: requesterId() },
		);
		const mapsBefore = await mapsOf(scrimPostId);

		await callMutation(
			() => mutations.replayMap({ scrimPostId, mapId: staleCurrentId }),
			{ user: posterId() },
		);

		expect(await mapsOf(scrimPostId)).toEqual(mapsBefore);
	});
});
