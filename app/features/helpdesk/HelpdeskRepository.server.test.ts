import { sub } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as ChatMessageFactory from "~/db/seed/factories/ChatMessageFactory";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { ADMIN_ID, STAFF_IDS } from "~/features/admin/admin-constants";
import { withUserId } from "~/utils/Test";
import * as HelpdeskRepository from "./HelpdeskRepository.server";

const users = UserFactory.pool();
const authorId = () => users.id(1);
const otherUserId = () => users.id(2);
const organizerId = () => users.id(3);
const teammateId = () => users.id(4);

beforeEach(async () => {
	await users.create(4);
});

describe("HelpdeskRepository.countOpenByAuthorId", () => {
	test("counts the author's unresolved posts of one helpdesk only", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: otherUserId(),
		});
		await HelpdeskPostFactory.createMany(2, { authorId: authorId() });
		await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ resolved: { outcome: "CANCELED" } },
		);
		await HelpdeskPostFactory.create({ authorId: authorId(), tournamentId });
		await HelpdeskPostFactory.create({ authorId: otherUserId() });

		expect(
			await HelpdeskRepository.countOpenByAuthorId({
				authorId: authorId(),
				tournamentId: null,
			}),
		).toBe(2);
		expect(
			await HelpdeskRepository.countOpenByAuthorId({
				authorId: authorId(),
				tournamentId,
			}),
		).toBe(1);
	});
});

describe("HelpdeskRepository.countRecentByAuthorId", () => {
	test("counts the author's posts of the last 24 hours on every helpdesk, resolved ones included", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: otherUserId(),
		});
		await HelpdeskPostFactory.create({ authorId: authorId() });
		await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ resolved: { outcome: "CANCELED" } },
		);
		await HelpdeskPostFactory.create({ authorId: authorId(), tournamentId });
		await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ createdAt: sub(new Date(), { hours: 25 }) },
		);
		await HelpdeskPostFactory.create({ authorId: otherUserId() });

		expect(await HelpdeskRepository.countRecentByAuthorId(authorId())).toBe(3);
	});
});

describe("HelpdeskRepository.findAllUnresolvedSiteForRecap", () => {
	test("returns the site's unresolved posts oldest first with the latest user message of each thread", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: otherUserId(),
		});
		const newer = await HelpdeskPostFactory.create({ authorId: authorId() });
		const older = await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ createdAt: sub(new Date(), { days: 1 }) },
		);
		await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ resolved: { outcome: "CANCELED" } },
		);
		await HelpdeskPostFactory.create({ authorId: authorId(), tournamentId });
		await ChatMessageFactory.create({
			roomId: newer.chatRoomId,
			authorUserId: otherUserId(),
		});
		await ChatMessageFactory.create({
			roomId: newer.chatRoomId,
			authorUserId: authorId(),
		});

		const posts = await HelpdeskRepository.findAllUnresolvedSiteForRecap();

		expect(posts.map((post) => post.id)).toEqual([older.id, newer.id]);
		expect(posts[0].lastMessage).toBeNull();
		expect(posts[1].lastMessage?.authorUserId).toBe(authorId());
	});
});

describe("HelpdeskRepository.findAllByAuthorId", () => {
	test("lists the author's unresolved posts first, newest first within both", async () => {
		const daysAgo = (days: number) => sub(new Date(), { days });

		const oldOpen = await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ createdAt: daysAgo(3) },
		);
		const newResolved = await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ createdAt: daysAgo(1), resolved: { outcome: "CANCELED" } },
		);
		const newOpen = await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ createdAt: daysAgo(2) },
		);
		const oldResolved = await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ createdAt: daysAgo(4), resolved: { outcome: "CANCELED" } },
		);
		await HelpdeskPostFactory.create({ authorId: otherUserId() });

		const posts = await HelpdeskRepository.findAllByAuthorId(authorId());

		expect(posts.map((post) => post.id)).toEqual([
			newOpen.id,
			oldOpen.id,
			newResolved.id,
			oldResolved.id,
		]);
	});
});

describe("HelpdeskRepository.findAllByTournamentIdForRequester", () => {
	test("lists the user's own and their team's posts of the tournament", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const { id: otherTournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const team = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: [authorId(), teammateId()],
		});
		const own = await HelpdeskPostFactory.create({
			authorId: authorId(),
			tournamentId,
		});
		const teams = await HelpdeskPostFactory.create({
			authorId: teammateId(),
			tournamentId,
			tournamentTeamId: team.id,
		});
		await HelpdeskPostFactory.create({ authorId: otherUserId(), tournamentId });
		await HelpdeskPostFactory.create({
			authorId: authorId(),
			tournamentId: otherTournamentId,
		});
		await HelpdeskPostFactory.create({ authorId: authorId() });

		const posts = await HelpdeskRepository.findAllByTournamentIdForRequester({
			tournamentId,
			userId: authorId(),
			tournamentTeamId: team.id,
		});

		expect(posts.map((post) => post.id)).toEqual(
			expect.arrayContaining([own.id, teams.id]),
		);
		expect(posts).toHaveLength(2);
	});
});

describe("HelpdeskRepository.findById", () => {
	test("lets the author and the site staff view a site post and only the author cancel it", async () => {
		const { id } = await HelpdeskPostFactory.create({ authorId: authorId() });

		const post = await HelpdeskRepository.findById(id);

		expect(post?.permissions.VIEW).toEqual([
			...new Set([authorId(), ADMIN_ID, ...STAFF_IDS]),
		]);
		expect(post?.permissions.CANCEL).toEqual([authorId()]);
	});

	test("lets the requester's team view a tournament post and add images to it, and its organizers handle it", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const team = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: [authorId(), teammateId()],
		});
		const { id } = await HelpdeskPostFactory.create({
			authorId: authorId(),
			tournamentId,
			tournamentTeamId: team.id,
		});

		const post = await HelpdeskRepository.findById(id);

		expect(post?.permissions.VIEW).toEqual(
			expect.arrayContaining([authorId(), teammateId(), organizerId()]),
		);
		expect(post?.permissions.VIEW).not.toContain(otherUserId());
		expect(post?.permissions.HANDLE).toEqual([organizerId()]);
		expect(post?.permissions.CANCEL).toEqual([authorId()]);
		expect(post?.permissions.ADD_IMAGES).toEqual([authorId(), teammateId()]);
	});

	test("nobody can cancel a resolved post", async () => {
		const { id } = await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ resolved: { outcome: "RESOLVED", resolvedByUserId: otherUserId() } },
		);

		const post = await HelpdeskRepository.findById(id);

		expect(post?.permissions.CANCEL).toEqual([]);
	});

	test("returns nothing for a post that doesn't exist", async () => {
		expect(await HelpdeskRepository.findById(9999)).toBeUndefined();
	});
});

describe("HelpdeskRepository.unlinkUser", () => {
	test("turns the posts naming the user into field-less 'Something else' posts, keeping their message", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: organizerId(),
		});
		const team = await TournamentTeamFactory.create({
			tournamentId,
			memberUserIds: [authorId(), otherUserId()],
		});
		const merge = await HelpdeskPostFactory.create({
			authorId: authorId(),
			category: "MERGE_ACCOUNTS",
			fields: { oldUser: otherUserId() },
			message: "my old account",
		});
		const removePlayer = await HelpdeskPostFactory.create({
			authorId: authorId(),
			tournamentId,
			tournamentTeamId: team.id,
			category: "REMOVE_PLAYER",
			fields: { member: String(otherUserId()) },
		});

		const unlinkedIds = await HelpdeskRepository.unlinkUser(otherUserId());

		expect(unlinkedIds).toEqual(
			expect.arrayContaining([merge.id, removePlayer.id]),
		);
		expect(unlinkedIds).toHaveLength(2);
		const mergeAfter = await HelpdeskRepository.findById(merge.id);
		expect(mergeAfter).toMatchObject({
			category: "OTHER",
			fields: {},
			message: "my old account",
		});
		const removePlayerAfter = await HelpdeskRepository.findById(
			removePlayer.id,
		);
		expect(removePlayerAfter).toMatchObject({
			category: "OTHER",
			fields: {},
			tournamentTeamId: team.id,
		});
	});

	test("leaves posts naming someone else or having the user's id in a text field as they are", async () => {
		const otherMerge = await HelpdeskPostFactory.create({
			authorId: authorId(),
			category: "MERGE_ACCOUNTS",
			fields: { oldUser: teammateId() },
		});
		const xRank = await HelpdeskPostFactory.create({
			authorId: authorId(),
			category: "LINK_X_RANK",
			fields: { playerId: String(otherUserId()) },
		});

		expect(await HelpdeskRepository.unlinkUser(otherUserId())).toEqual([]);
		expect(await HelpdeskRepository.findById(otherMerge.id)).toMatchObject({
			category: "MERGE_ACCOUNTS",
			fields: { oldUser: teammateId() },
		});
		expect(await HelpdeskRepository.findById(xRank.id)).toMatchObject({
			category: "LINK_X_RANK",
		});
	});
});

describe("HelpdeskRepository.resolve", () => {
	test("records the outcome and who resolved it", async () => {
		const { id } = await HelpdeskPostFactory.create({ authorId: authorId() });

		await withUserId(authorId(), () =>
			HelpdeskRepository.resolve({ id, outcome: "CANCELED" }),
		);

		const post = await HelpdeskRepository.findById(id);
		expect(post?.outcome).toBe("CANCELED");
		expect(post?.resolvedAt).not.toBeNull();
	});

	test("leaves an already resolved post as it was", async () => {
		const { id } = await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ resolved: { outcome: "RESOLVED", resolvedByUserId: otherUserId() } },
		);

		await withUserId(authorId(), () =>
			HelpdeskRepository.resolve({ id, outcome: "CANCELED" }),
		);

		expect((await HelpdeskRepository.findById(id))?.outcome).toBe("RESOLVED");
	});
});

describe("HelpdeskRepository.insertInternalChatRoom", () => {
	test("gives the post one notes room however many times it is called", async () => {
		const { id } = await HelpdeskPostFactory.create({ authorId: authorId() });

		const first = await HelpdeskRepository.insertInternalChatRoom(id);
		const second = await HelpdeskRepository.insertInternalChatRoom(id);

		expect(second).toBe(first);
		expect((await HelpdeskRepository.findById(id))?.internalChatRoomId).toBe(
			first,
		);
	});
});

describe("HelpdeskRepository.findAllByChatRoomIds", () => {
	test("finds the posts by their thread or their notes room", async () => {
		const post = await HelpdeskPostFactory.create(
			{ authorId: authorId() },
			{ notes: true },
		);
		const notesRoomId = post.internalChatRoomId!;

		const byThread = await HelpdeskRepository.findAllByChatRoomIds(
			[post.chatRoomId, notesRoomId],
			"chatRoomId",
		);
		const byNotes = await HelpdeskRepository.findAllByChatRoomIds(
			[post.chatRoomId, notesRoomId],
			"internalChatRoomId",
		);

		expect(byThread.map((row) => [row.id, row.chatRoomId])).toEqual([
			[post.id, post.chatRoomId],
		]);
		expect(byNotes.map((row) => [row.id, row.chatRoomId])).toEqual([
			[post.id, notesRoomId],
		]);
	});
});
