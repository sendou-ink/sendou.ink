import { db } from "~/db/sql";
import type { Tables, TablesInsertable } from "~/db/tables";
import { ADMIN_ID, STAFF_IDS } from "~/features/admin/admin-constants";
import { actorId } from "~/features/auth/core/user.server";
import { databaseTimestampNow } from "~/utils/dates";
import { commonUserSelect, jsonObjectFrom } from "~/utils/kysely.server";
import type { HelpdeskOutcome } from "./helpdesk-constants";

const SITE_HANDLER_IDS = [ADMIN_ID, ...STAFF_IDS];

const AUTHOR_POSTS_LIMIT = 100;

/**
 * The post with its requester and assignee. Its requester and the site staff may view it and the
 * requester may cancel it while it is unresolved.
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
			VIEW: [row.authorId, ...SITE_HANDLER_IDS],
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

/** Files a new post. */
export async function insert(
	args: Omit<TablesInsertable["HelpdeskPost"], "fields"> & {
		fields: Tables["HelpdeskPost"]["fields"];
	},
) {
	const row = await db
		.insertInto("HelpdeskPost")
		.values({ ...args, fields: JSON.stringify(args.fields) })
		.returning("id")
		.executeTakeFirstOrThrow();

	return row.id;
}

/** Resolves an unresolved post with the outcome, recording the actor in `resolvedByUserId`. Resolved posts are left as they are. */
export async function resolve({
	id,
	outcome,
}: {
	id: number;
	outcome: HelpdeskOutcome;
}) {
	await db
		.updateTable("HelpdeskPost")
		.set({
			resolvedAt: databaseTimestampNow(),
			resolvedByUserId: actorId(),
			outcome,
		})
		.where("HelpdeskPost.id", "=", id)
		.where("HelpdeskPost.resolvedAt", "is", null)
		.execute();
}
