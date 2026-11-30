import { db } from "~/db/sql";
import type { Tables, TablesInsertable } from "~/db/tables";
import { SITE_STAFF_IDS } from "~/features/admin/admin-constants";
import { actorId } from "~/features/auth/core/user.server";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { commonUserSelect, jsonObjectFrom } from "~/utils/kysely.server";
import {
	HELPDESK_CHAT_ROOM_EXPIRES_AT,
	type HelpdeskOutcome,
} from "./helpdesk-constants";

const AUTHOR_POSTS_LIMIT = 100;

/**
 * The post with its requester and assignee. Its requester and the site staff may view it, the
 * site staff handle it and the requester may cancel it while it is unresolved.
 */
export async function findById(id: number) {
	const row = await db
		.selectFrom("HelpdeskPost")
		.select((eb) => [
			"HelpdeskPost.id",
			"HelpdeskPost.authorId",
			"HelpdeskPost.tournamentId",
			"HelpdeskPost.category",
			"HelpdeskPost.fields",
			"HelpdeskPost.message",
			"HelpdeskPost.assignedUserId",
			"HelpdeskPost.resolvedAt",
			"HelpdeskPost.outcome",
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
		])
		.where("HelpdeskPost.id", "=", id)
		.executeTakeFirst();

	if (!row?.author) return;

	return {
		...row,
		author: row.author,
		permissions: {
			VIEW: [row.authorId, ...SITE_STAFF_IDS],
			HANDLE: SITE_STAFF_IDS,
			CANCEL: row.resolvedAt === null ? [row.authorId] : [],
		},
	};
}

/** The user's posts on every helpdesk, unresolved ones first and newest first within both. */
export function findAllByAuthorId(authorId: number) {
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
		.where("HelpdeskPost.authorId", "=", authorId)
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
		.select([
			"HelpdeskPost.id",
			"HelpdeskPost.authorId",
			"HelpdeskPost.tournamentId",
			"HelpdeskPost.resolvedAt",
			`HelpdeskPost.${column} as roomId`,
		])
		.where(`HelpdeskPost.${column}`, "in", roomIds)
		.execute();

	return rows.flatMap(({ roomId, ...row }) =>
		roomId === null ? [] : [{ ...row, chatRoomId: roomId }],
	);
}

/** Files a new post together with its thread, which opens with a "created" line. */
export async function insert(
	args: Omit<TablesInsertable["HelpdeskPost"], "fields" | "chatRoomId"> & {
		fields: Tables["HelpdeskPost"]["fields"];
	},
) {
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
