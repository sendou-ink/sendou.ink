import { subHours } from "date-fns";
import { type ExpressionBuilder, sql, type Transaction } from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { DB, Tables, TablesInsertable } from "~/db/tables";
import { SITE_STAFF_IDS } from "~/features/admin/admin-constants";
import { actorId } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import {
	commonUserSelect,
	concatUserSubmittedImagePrefix,
	jsonArrayFrom,
	jsonObjectFrom,
} from "~/utils/kysely.server";
import * as HelpdeskCategory from "./core/HelpdeskCategory";
import * as HelpdeskPost from "./core/HelpdeskPost";
import {
	HELPDESK_CHAT_ROOM_EXPIRES_AT,
	type HelpdeskCategory as HelpdeskCategoryName,
	type HelpdeskOutcome,
	type HelpdeskPostStatus,
} from "./helpdesk-constants";

const AUTHOR_POSTS_LIMIT = 100;
export const INBOX_RESOLVED_PAGE_SIZE = 12;

/**
 * The post with its requester, assignee, images and the users a handler added to its thread. Its handlers
 * are the site staff for a site post and the tournament's organizers for a tournament post. Its requesters
 * (the author, on a tournament post their team, and the added users), its handlers and the site staff may
 * view it, the author may cancel it while it is unresolved and the requesters may add images to it while it
 * is unresolved.
 * `ANSWER` (replying, taking, resolving and reopening it) is every handler's but on a ban appeal of a user
 * staff banned only the admin's, see `HelpdeskPost.answererIdsOf`.
 * The images are never validated, so only show them to who may view the post.
 */
export async function findById(id: number) {
	const row = await db
		.selectFrom("HelpdeskPost")
		.select((eb) => [
			"HelpdeskPost.id",
			"HelpdeskPost.authorId",
			"HelpdeskPost.tournamentId",
			"HelpdeskPost.tournamentTeamId",
			"HelpdeskPost.category",
			"HelpdeskPost.fields",
			"HelpdeskPost.message",
			"HelpdeskPost.assignedUserId",
			"HelpdeskPost.resolvedAt",
			"HelpdeskPost.outcome",
			"HelpdeskPost.isEscalated",
			"HelpdeskPost.createdAt",
			"HelpdeskPost.chatRoomId",
			"HelpdeskPost.internalChatRoomId",
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("User.id", "=", "HelpdeskPost.authorId"),
			).as("author"),
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("User.id", "=", "HelpdeskPost.assignedUserId"),
			).as("assignedUser"),
			jsonArrayFrom(
				eb
					.selectFrom("HelpdeskPostImage")
					.innerJoin(
						"UnvalidatedUserSubmittedImage",
						"UnvalidatedUserSubmittedImage.id",
						"HelpdeskPostImage.imgId",
					)
					.select((imageEb) => [
						"UnvalidatedUserSubmittedImage.id",
						concatUserSubmittedImagePrefix(
							imageEb.ref("UnvalidatedUserSubmittedImage.url"),
						).as("url"),
					])
					.whereRef("HelpdeskPostImage.postId", "=", "HelpdeskPost.id")
					.orderBy("HelpdeskPostImage.imgId", "asc"),
			).as("images"),
			jsonArrayFrom(
				eb
					.selectFrom("HelpdeskPostParticipant")
					.innerJoin("User", "User.id", "HelpdeskPostParticipant.userId")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("HelpdeskPostParticipant.postId", "=", "HelpdeskPost.id")
					.orderBy("HelpdeskPostParticipant.createdAt", "asc")
					.orderBy("HelpdeskPostParticipant.userId", "asc"),
			).as("addedUsers"),
			teamMemberIdsQuery(eb).as("teamMemberIds"),
		])
		.where("HelpdeskPost.id", "=", id)
		.executeTakeFirst();

	if (!row?.author) return;

	const { teamMemberIds, ...post } = row;
	const handlerIds =
		post.tournamentId === null
			? SITE_STAFF_IDS
			: ((
					await TournamentRepository.findOrganizerPermissionsByTournamentIds([
						post.tournamentId,
					])
				).get(post.tournamentId)?.ORGANIZE ?? []);
	const requesterIds = requesterIdsOf({
		authorId: post.authorId,
		teamMemberIds,
		addedUserIds: post.addedUsers,
	});

	return {
		...post,
		author: row.author,
		permissions: {
			VIEW: R.unique([...requesterIds, ...handlerIds, ...SITE_STAFF_IDS]),
			HANDLE: handlerIds,
			ANSWER: HelpdeskPost.answererIdsOf(
				{
					...post,
					isAuthorBannedByStaff: Bans.isBannedByStaff(post.authorId),
				},
				handlerIds,
			),
			CANCEL: post.resolvedAt === null ? [post.authorId] : [],
			ADD_IMAGES: post.resolvedAt === null ? requesterIds : [],
		},
	};
}

/**
 * A helpdesk's posts in one status for its inbox, of one category when `category` is given: the site's
 * helpdesk when `tournamentId` is `null`. Open and assigned posts come all of them oldest first, resolved
 * ones the latest resolved first, one 1-based `page` of {@link INBOX_RESOLVED_PAGE_SIZE} at a time.
 */
export async function findAllForInbox({
	tournamentId,
	status,
	category,
	page = 1,
}: {
	tournamentId: number | null;
	status: HelpdeskPostStatus;
	category: HelpdeskCategoryName | null;
	/** Only pages the resolved posts. */
	page?: number;
}) {
	let query = db
		.selectFrom("HelpdeskPost")
		.innerJoin("User", "User.id", "HelpdeskPost.authorId")
		.select((eb) => [
			"HelpdeskPost.id",
			"HelpdeskPost.tournamentId",
			"HelpdeskPost.category",
			"HelpdeskPost.message",
			"HelpdeskPost.isEscalated",
			"HelpdeskPost.assignedUserId",
			"HelpdeskPost.outcome",
			"HelpdeskPost.createdAt",
			"HelpdeskPost.resolvedAt",
			"HelpdeskPost.chatRoomId",
			"HelpdeskPost.internalChatRoomId",
			"User.patronTier as authorPatronTier",
			jsonObjectFrom(
				eb
					.selectFrom("User as Author")
					.select((userEb) => commonUserSelect(userEb, { alias: "Author" }))
					.whereRef("Author.id", "=", "HelpdeskPost.authorId"),
			).as("author"),
			jsonObjectFrom(
				eb
					.selectFrom("User as Assignee")
					.select((userEb) => commonUserSelect(userEb, { alias: "Assignee" }))
					.whereRef("Assignee.id", "=", "HelpdeskPost.assignedUserId"),
			).as("assignedUser"),
		])
		.where("HelpdeskPost.tournamentId", "is", tournamentId);

	if (category) {
		query = query.where("HelpdeskPost.category", "=", category);
	}

	switch (status) {
		case "OPEN":
			query = query
				.where("HelpdeskPost.resolvedAt", "is", null)
				.where("HelpdeskPost.assignedUserId", "is", null)
				.orderBy("HelpdeskPost.createdAt", "asc");
			break;
		case "ASSIGNED":
			query = query
				.where("HelpdeskPost.resolvedAt", "is", null)
				.where("HelpdeskPost.assignedUserId", "is not", null)
				.orderBy("HelpdeskPost.createdAt", "asc");
			break;
		case "RESOLVED":
			query = query
				.where("HelpdeskPost.resolvedAt", "is not", null)
				.orderBy("HelpdeskPost.resolvedAt", "desc")
				.limit(INBOX_RESOLVED_PAGE_SIZE)
				.offset((page - 1) * INBOX_RESOLVED_PAGE_SIZE);
			break;
	}

	const rows = await query.orderBy("HelpdeskPost.id", "asc").execute();

	return rows.flatMap((row) =>
		row.author ? [{ ...row, author: row.author }] : [],
	);
}

/** What places a post in its helpdesk's inbox: its helpdesk, category and status. `undefined` when there is no such post. */
export function findInboxPlacingById(id: number) {
	return db
		.selectFrom("HelpdeskPost")
		.select([
			"HelpdeskPost.id",
			"HelpdeskPost.tournamentId",
			"HelpdeskPost.category",
			"HelpdeskPost.assignedUserId",
			"HelpdeskPost.resolvedAt",
		])
		.where("HelpdeskPost.id", "=", id)
		.executeTakeFirst();
}

/**
 * The 1-based page of its inbox's Resolved tab a resolved post is on, among the posts of one category when
 * `category` is given, in the order of {@link findAllForInbox}.
 */
export async function findResolvedPageOf({
	post,
	category,
}: {
	post: { id: number; tournamentId: number | null; resolvedAt: number };
	category: HelpdeskCategoryName | null;
}) {
	let query = db
		.selectFrom("HelpdeskPost")
		.select((eb) => eb.fn.countAll<number>().as("listedBefore"))
		.where("HelpdeskPost.tournamentId", "is", post.tournamentId)
		.where((eb) =>
			eb.or([
				eb("HelpdeskPost.resolvedAt", ">", post.resolvedAt),
				eb.and([
					eb("HelpdeskPost.resolvedAt", "=", post.resolvedAt),
					eb("HelpdeskPost.id", "<", post.id),
				]),
			]),
		);

	if (category) {
		query = query.where("HelpdeskPost.category", "=", category);
	}

	const { listedBefore } = await query.executeTakeFirstOrThrow();

	return Math.floor(listedBefore / INBOX_RESOLVED_PAGE_SIZE) + 1;
}

/** How many posts a helpdesk's inbox has in each status, of one category when `category` is given. */
export async function countAllForInboxByStatus({
	tournamentId,
	category,
}: {
	tournamentId: number | null;
	category: HelpdeskCategoryName | null;
}): Promise<Record<HelpdeskPostStatus, number>> {
	let query = db
		.selectFrom("HelpdeskPost")
		.select((eb) => [
			eb.fn
				.sum<number>(
					eb
						.case()
						.when(
							eb.and([
								eb("HelpdeskPost.resolvedAt", "is", null),
								eb("HelpdeskPost.assignedUserId", "is", null),
							]),
						)
						.then(1)
						.else(0)
						.end(),
				)
				.as("open"),
			eb.fn
				.sum<number>(
					eb
						.case()
						.when(
							eb.and([
								eb("HelpdeskPost.resolvedAt", "is", null),
								eb("HelpdeskPost.assignedUserId", "is not", null),
							]),
						)
						.then(1)
						.else(0)
						.end(),
				)
				.as("assigned"),
			eb.fn
				.sum<number>(
					eb
						.case()
						.when("HelpdeskPost.resolvedAt", "is not", null)
						.then(1)
						.else(0)
						.end(),
				)
				.as("resolved"),
		])
		.where("HelpdeskPost.tournamentId", "is", tournamentId);

	if (category) {
		query = query.where("HelpdeskPost.category", "=", category);
	}

	const row = await query.executeTakeFirstOrThrow();

	return {
		OPEN: row.open ?? 0,
		ASSIGNED: row.assigned ?? 0,
		RESOLVED: row.resolved ?? 0,
	};
}

/**
 * The site helpdesk's unresolved posts for the staff's daily recap, oldest first, each with the latest
 * message a user (not the system) wrote in its thread.
 */
export async function findAllUnresolvedSiteForRecap() {
	const rows = await db
		.selectFrom("HelpdeskPost")
		.select((eb) => [
			"HelpdeskPost.id",
			"HelpdeskPost.authorId",
			"HelpdeskPost.category",
			"HelpdeskPost.assignedUserId",
			"HelpdeskPost.isEscalated",
			"HelpdeskPost.createdAt",
			jsonObjectFrom(
				eb
					.selectFrom("ChatMessage")
					.select(["ChatMessage.authorUserId", "ChatMessage.createdAt"])
					.whereRef("ChatMessage.roomId", "=", "HelpdeskPost.chatRoomId")
					.where("ChatMessage.type", "is", null)
					.orderBy("ChatMessage.id", "desc")
					.limit(1),
			).as("lastMessage"),
		])
		.where("HelpdeskPost.tournamentId", "is", null)
		.where("HelpdeskPost.resolvedAt", "is", null)
		.orderBy("HelpdeskPost.createdAt", "asc")
		.orderBy("HelpdeskPost.id", "asc")
		.execute();

	return rows.map((row) => ({ ...row, isEscalated: Boolean(row.isEscalated) }));
}

/** The user's posts on every helpdesk with the name of a tournament post's tournament, unresolved ones first and newest first within both. */
export function findAllByAuthorId(authorId: number) {
	return db
		.selectFrom("HelpdeskPost")
		.leftJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"HelpdeskPost.tournamentId",
		)
		.select([
			"HelpdeskPost.id",
			"HelpdeskPost.tournamentId",
			"CalendarEvent.name as tournamentName",
			"HelpdeskPost.category",
			"HelpdeskPost.message",
			"HelpdeskPost.assignedUserId",
			"HelpdeskPost.resolvedAt",
			"HelpdeskPost.outcome",
			"HelpdeskPost.createdAt",
		])
		.where("HelpdeskPost.authorId", "=", authorId)
		.orderBy((eb) => eb("HelpdeskPost.resolvedAt", "is", null), "desc")
		.orderBy("HelpdeskPost.createdAt", "desc")
		.orderBy("HelpdeskPost.id", "desc")
		.limit(AUTHOR_POSTS_LIMIT)
		.execute();
}

/**
 * The posts of a tournament's helpdesk the user may see as a requester: their own and their team's,
 * unresolved ones first and newest first within both.
 */
export function findAllByTournamentIdForRequester({
	tournamentId,
	userId,
	tournamentTeamId,
}: {
	tournamentId: number;
	userId: number;
	tournamentTeamId: number | null;
}) {
	return db
		.selectFrom("HelpdeskPost")
		.select([
			"HelpdeskPost.id",
			"HelpdeskPost.tournamentId",
			"HelpdeskPost.category",
			"HelpdeskPost.message",
			"HelpdeskPost.assignedUserId",
			"HelpdeskPost.resolvedAt",
			"HelpdeskPost.outcome",
			"HelpdeskPost.createdAt",
		])
		.where("HelpdeskPost.tournamentId", "=", tournamentId)
		.where((eb) =>
			eb.or([
				eb("HelpdeskPost.authorId", "=", userId),
				...(tournamentTeamId === null
					? []
					: [eb("HelpdeskPost.tournamentTeamId", "=", tournamentTeamId)]),
			]),
		)
		.orderBy((eb) => eb("HelpdeskPost.resolvedAt", "is", null), "desc")
		.orderBy("HelpdeskPost.createdAt", "desc")
		.orderBy("HelpdeskPost.id", "desc")
		.limit(AUTHOR_POSTS_LIMIT)
		.execute();
}

/** How many unresolved posts the user has on one helpdesk: the site's when `tournamentId` is `null`. */
export async function countOpenByAuthorId({
	authorId,
	tournamentId,
}: {
	authorId: number;
	tournamentId: number | null;
}) {
	const row = await db
		.selectFrom("HelpdeskPost")
		.select((eb) => eb.fn.countAll<number>().as("count"))
		.where("HelpdeskPost.authorId", "=", authorId)
		.where("HelpdeskPost.resolvedAt", "is", null)
		.where("HelpdeskPost.tournamentId", "is", tournamentId)
		.executeTakeFirstOrThrow();

	return row.count;
}

/** How many posts the user filed in the last 24 hours on every helpdesk, resolved ones included. */
export async function countRecentByAuthorId(authorId: number) {
	const row = await db
		.selectFrom("HelpdeskPost")
		.select((eb) => eb.fn.countAll<number>().as("count"))
		.where("HelpdeskPost.authorId", "=", authorId)
		.where(
			"HelpdeskPost.createdAt",
			">",
			dateToDatabaseTimestamp(subHours(new Date(), 24)),
		)
		.executeTakeFirstOrThrow();

	return row.count;
}

/** The common fields of the users, for showing the users a post's fields refer to. */
export function findAllUsersByIds(userIds: number[]) {
	if (userIds.length === 0) return Promise.resolve([]);

	return db
		.selectFrom("User")
		.select((eb) => commonUserSelect(eb))
		.where("User.id", "in", userIds)
		.execute();
}

/**
 * The posts owning the chat rooms, for resolving the rooms: `chatRoomId` names the thread rooms
 * and `internalChatRoomId` the notes rooms. Each row's `chatRoomId` is the room it owns of the two.
 */
export async function findAllByChatRoomIds(
	roomIds: number[],
	column: "chatRoomId" | "internalChatRoomId",
) {
	if (roomIds.length === 0) return [];

	const rows = await db
		.selectFrom("HelpdeskPost")
		.select((eb) => [
			"HelpdeskPost.id",
			"HelpdeskPost.authorId",
			"HelpdeskPost.tournamentId",
			"HelpdeskPost.category",
			"HelpdeskPost.resolvedAt",
			`HelpdeskPost.${column} as roomId`,
			teamMemberIdsQuery(eb).as("teamMemberIds"),
			addedUserIdsQuery(eb).as("addedUserIds"),
		])
		.where(`HelpdeskPost.${column}`, "in", roomIds)
		.execute();

	return rows.flatMap(({ roomId, teamMemberIds, addedUserIds, ...row }) =>
		roomId === null
			? []
			: [
					{
						...row,
						chatRoomId: roomId,
						/** The author, on a tournament post the members of their team, and the users a handler added. */
						requesterIds: requesterIdsOf({
							authorId: row.authorId,
							teamMemberIds,
							addedUserIds,
						}),
					},
				],
	);
}

/**
 * Files a new post together with its thread, which opens with a "created" line, and its images
 * (`imageUrls`, file names of uploaded images), which stay unvalidated and out of the validation queue.
 */
export async function insert({
	imageUrls = [],
	...args
}: Omit<TablesInsertable["HelpdeskPost"], "fields" | "chatRoomId"> & {
	fields: Tables["HelpdeskPost"]["fields"];
	imageUrls?: string[];
}) {
	const inserted = await db.transaction().execute(async (trx) => {
		const room = await ChatRepository.insertRoom(
			{ type: "HELPDESK_POST", expiresAt: HELPDESK_CHAT_ROOM_EXPIRES_AT },
			trx,
		);
		const post = await trx
			.insertInto("HelpdeskPost")
			.values({
				...args,
				fields: JSON.stringify(args.fields),
				chatRoomId: room.id,
			})
			.returning(["id", "chatRoomId"])
			.executeTakeFirstOrThrow();
		await insertImagesInTransaction(
			{ postId: post.id, submitterUserId: args.authorId, imageUrls },
			trx,
		);
		const message = await ChatRepository.insertSystemMessage(
			{
				roomId: room.id,
				type: "HELPDESK_CREATED",
				authorUserId: args.authorId,
			},
			trx,
		);

		return { id: post.id, chatRoomId: room.id, messageId: message.id };
	});

	await ChatRepository.upsertReadIndicator({
		userId: args.authorId,
		roomId: inserted.chatRoomId,
		lastSeenMessageId: inserted.messageId,
	});

	return { id: inserted.id, chatRoomId: inserted.chatRoomId };
}

/**
 * Attaches images to an already filed post (`imageUrls`, file names of uploaded images), which like the
 * ones it was filed with stay unvalidated and out of the validation queue.
 */
export function insertImages(args: {
	postId: number;
	submitterUserId: number;
	imageUrls: string[];
}) {
	return db
		.transaction()
		.execute((trx) => insertImagesInTransaction(args, trx));
}

/** Gives the post its internal notes room unless it has one, returning the post's notes room id. */
export async function insertInternalChatRoom(postId: number) {
	return db.transaction().execute(async (trx) => {
		const existing = await trx
			.selectFrom("HelpdeskPost")
			.select("HelpdeskPost.internalChatRoomId")
			.where("HelpdeskPost.id", "=", postId)
			.executeTakeFirstOrThrow();
		if (existing.internalChatRoomId !== null) {
			return existing.internalChatRoomId;
		}

		const room = await ChatRepository.insertRoom(
			{ type: "HELPDESK_NOTES", expiresAt: HELPDESK_CHAT_ROOM_EXPIRES_AT },
			trx,
		);
		await trx
			.updateTable("HelpdeskPost")
			.set({ internalChatRoomId: room.id })
			.where("HelpdeskPost.id", "=", postId)
			.execute();

		return room.id;
	});
}

/** Resolves an unresolved post with the outcome, recording the actor in `resolvedByUserId`. Resolved posts are left as they are, returning `false`. */
export async function resolve({
	id,
	outcome,
}: {
	id: number;
	outcome: HelpdeskOutcome;
}) {
	const result = await db
		.updateTable("HelpdeskPost")
		.set({
			resolvedAt: databaseTimestampNow(),
			resolvedByUserId: actorId(),
			outcome,
		})
		.where("HelpdeskPost.id", "=", id)
		.where("HelpdeskPost.resolvedAt", "is", null)
		.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}

/** Resolves every unresolved post of the tournament as the actor, returning the ones it resolved. */
export function resolveAllByTournamentId(tournamentId: number) {
	return db
		.updateTable("HelpdeskPost")
		.set({
			resolvedAt: databaseTimestampNow(),
			resolvedByUserId: actorId(),
			outcome: "RESOLVED",
		})
		.where("HelpdeskPost.tournamentId", "=", tournamentId)
		.where("HelpdeskPost.resolvedAt", "is", null)
		.returning(["HelpdeskPost.id", "HelpdeskPost.chatRoomId"])
		.execute();
}

/**
 * Assigns the unresolved post to the user, taking it over from its assignee unless `onlyIfUnassigned`.
 * Returns whether the assignee changed.
 */
export async function assign({
	id,
	userId,
	onlyIfUnassigned = false,
}: {
	id: number;
	userId: number;
	onlyIfUnassigned?: boolean;
}) {
	let query = db
		.updateTable("HelpdeskPost")
		.set({ assignedUserId: userId })
		.where("HelpdeskPost.id", "=", id)
		.where("HelpdeskPost.resolvedAt", "is", null);

	query = onlyIfUnassigned
		? query.where("HelpdeskPost.assignedUserId", "is", null)
		: query.where((eb) =>
				eb.or([
					eb("HelpdeskPost.assignedUserId", "is", null),
					eb("HelpdeskPost.assignedUserId", "!=", userId),
				]),
			);

	const result = await query.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}

/** Puts an assigned unresolved post back to waiting for a handler. Returns whether it was assigned. */
export async function unassign(id: number) {
	const result = await db
		.updateTable("HelpdeskPost")
		.set({ assignedUserId: null })
		.where("HelpdeskPost.id", "=", id)
		.where("HelpdeskPost.resolvedAt", "is", null)
		.where("HelpdeskPost.assignedUserId", "is not", null)
		.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}

/** Takes a resolved post back to unresolved, keeping its assignee. Returns whether it was resolved. */
export async function reopen(id: number) {
	const result = await db
		.updateTable("HelpdeskPost")
		.set({ resolvedAt: null, resolvedByUserId: null, outcome: null })
		.where("HelpdeskPost.id", "=", id)
		.where("HelpdeskPost.resolvedAt", "is not", null)
		.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}

/** Marks the post as escalated to the admin, or takes the mark off. */
export async function updateIsEscalated({
	id,
	isEscalated,
}: {
	id: number;
	isEscalated: boolean;
}) {
	await db
		.updateTable("HelpdeskPost")
		.set({ isEscalated: isEscalated ? 1 : 0 })
		.where("HelpdeskPost.id", "=", id)
		.execute();
}

/** Adds the user to the post's thread, returning `false` when they already were added. */
export async function insertParticipant({
	postId,
	userId,
}: {
	postId: number;
	userId: number;
}) {
	const inserted = await db
		.insertInto("HelpdeskPostParticipant")
		.values({ postId, userId })
		.onConflict((oc) => oc.columns(["postId", "userId"]).doNothing())
		.returning("HelpdeskPostParticipant.userId")
		.executeTakeFirst();

	return inserted !== undefined;
}

/** Takes the user a handler added out of the post's thread, returning `false` when they weren't added. */
export async function deleteParticipant({
	postId,
	userId,
}: {
	postId: number;
	userId: number;
}) {
	const result = await db
		.deleteFrom("HelpdeskPostParticipant")
		.where("HelpdeskPostParticipant.postId", "=", postId)
		.where("HelpdeskPostParticipant.userId", "=", userId)
		.executeTakeFirst();

	return result.numDeletedRows > 0n;
}

/**
 * Turns the posts whose fields name the user (e.g. the old account of an account merge) into "Something else"
 * posts without fields, so they no longer refer to the user, keeping their message, images, thread and status.
 * For deleting the user. Returns the ids of the posts it changed.
 */
export async function unlinkUser(userId: number, trx?: Transaction<DB>) {
	const executor = trx ?? db;

	// fields is a JSON object and a user id in it is stored as a number or a string depending on the field
	const candidates = await executor
		.selectFrom("HelpdeskPost")
		.select(["HelpdeskPost.id", "HelpdeskPost.category", "HelpdeskPost.fields"])
		.where(
			sql<boolean>`exists (select 1 from json_each("HelpdeskPost"."fields") where "value" in (${userId}, ${String(userId)}))`,
		)
		.execute();

	const postIds = candidates
		.filter((post) =>
			HelpdeskCategory.userIdsOf(post.category, post.fields).includes(userId),
		)
		.map((post) => post.id);
	if (postIds.length === 0) return [];

	await executor
		.updateTable("HelpdeskPost")
		.set({ category: "OTHER", fields: JSON.stringify({}) })
		.where("HelpdeskPost.id", "in", postIds)
		.execute();

	return postIds;
}

function requesterIdsOf({
	authorId,
	teamMemberIds,
	addedUserIds,
}: {
	authorId: number;
	teamMemberIds: Array<{ userId: number }>;
	addedUserIds: Array<{ id: number }>;
}) {
	return R.unique([
		authorId,
		...teamMemberIds.map((member) => member.userId),
		...addedUserIds.map((user) => user.id),
	]);
}

function addedUserIdsQuery(eb: ExpressionBuilder<DB, "HelpdeskPost">) {
	return jsonArrayFrom(
		eb
			.selectFrom("HelpdeskPostParticipant")
			.select("HelpdeskPostParticipant.userId as id")
			.whereRef("HelpdeskPostParticipant.postId", "=", "HelpdeskPost.id"),
	);
}

function teamMemberIdsQuery(eb: ExpressionBuilder<DB, "HelpdeskPost">) {
	return jsonArrayFrom(
		eb
			.selectFrom("TournamentTeamMember")
			.select("TournamentTeamMember.userId")
			.whereRef(
				"TournamentTeamMember.tournamentTeamId",
				"=",
				"HelpdeskPost.tournamentTeamId",
			),
	);
}

async function insertImagesInTransaction(
	{
		postId,
		submitterUserId,
		imageUrls,
	}: { postId: number; submitterUserId: number; imageUrls: string[] },
	trx: Transaction<DB>,
) {
	for (const url of imageUrls) {
		const image = await ImageRepository.insert(
			{ submitterUserId, url, validatedAt: null },
			trx,
		);
		await trx
			.insertInto("HelpdeskPostImage")
			.values({ postId, imgId: image.id })
			.execute();
	}
}
