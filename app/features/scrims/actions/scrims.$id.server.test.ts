import { add } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as ScrimPostFactory from "~/db/seed/factories/ScrimPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { notify } from "~/features/notifications/core/notify.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { withUserId, wrappedAction } from "~/utils/Test";
import * as ScrimMapListRepository from "../ScrimMapListRepository.server";
import * as ScrimMapRepository from "../ScrimMapRepository.server";
import * as ScrimPostRepository from "../ScrimPostRepository.server";
import { SCRIMS_CHANNEL } from "../scrims-constants";
import type { scrimIdActionSchema } from "../scrims-schemas";
import { action } from "./scrims.$id.server";

vi.mock("~/features/chat/ChatSystemMessage.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("~/features/chat/ChatSystemMessage.server")
	>()),
	send: vi.fn(),
}));

vi.mock("~/features/notifications/core/notify.server", () => ({
	notify: vi.fn(),
}));

const scrimAction = wrappedAction<typeof scrimIdActionSchema>({
	action,
	isJsonSubmission: true,
});

const users = UserFactory.pool();

const posterId = () => users.id(1);
const posterTeammateId = () => users.id(2);
const requesterId = () => users.id(3);

describe("Canceling a scrim", () => {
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

	const cancelAs = (userId: number, postId: number) =>
		scrimAction(
			{ _action: "CANCEL_SCRIM", reason: "Can't make it" },
			{ user: userId, params: { id: String(postId) } },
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

describe("Submitting a map list for a scrim", () => {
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
			scrimAction(
				{
					_action: "SUBMIT_MAP_LIST",
					source: "TOURNAMENT",
					tournamentId: draft.id,
				},
				{ user: posterId(), params: { id: String(post.id) } },
			),
		).rejects.toThrow("404");
		expect(
			await ScrimMapListRepository.findMapListsByScrimPostId(post.id),
		).toEqual([]);
	});
});

describe("Changing the maps of a scrim from an out of date page", () => {
	beforeEach(async () => {
		await users.create(3);
	});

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
			await actAs(posterId(), post.id, {
				_action: "REPORT_MAP",
				mapId: current.id,
				winnerSide,
			});
		}

		return post.id;
	};

	const mapsOf = (postId: number) =>
		ScrimMapRepository.findMapsByScrimPostId(postId);

	const actAs = (
		userId: number,
		postId: number,
		body: Parameters<typeof scrimAction>[0],
	) => scrimAction(body, { user: userId, params: { id: String(postId) } });

	test("undoing a map that is no longer the latest reported one changes nothing", async () => {
		const postId = await createScrimWithMapsReported(["ALPHA", "BRAVO"]);
		const latestId = (await mapsOf(postId))[1]!.id;

		await actAs(posterId(), postId, { _action: "UNDO_MAP", mapId: latestId });
		const response = await actAs(requesterId(), postId, {
			_action: "UNDO_MAP",
			mapId: latestId,
		});

		expect(response).toBeNull();
		expect((await mapsOf(postId)).map((map) => map.winnerSide)).toEqual([
			"ALPHA",
			null,
		]);
	});

	test("replaying onto a map that is no longer the current one changes nothing", async () => {
		const postId = await createScrimWithMapsReported(["ALPHA"]);
		const staleCurrentId = (await mapsOf(postId))[1]!.id;
		await actAs(requesterId(), postId, {
			_action: "REPORT_MAP",
			mapId: staleCurrentId,
			winnerSide: "BRAVO",
		});
		const mapsBefore = await mapsOf(postId);

		const response = await actAs(posterId(), postId, {
			_action: "REPLAY_MAP",
			mapId: staleCurrentId,
		});

		expect(response).toBeNull();
		expect(await mapsOf(postId)).toEqual(mapsBefore);
	});
});
