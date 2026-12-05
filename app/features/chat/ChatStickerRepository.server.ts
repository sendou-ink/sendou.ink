import { db } from "~/db/sql";
import type { TablesInsertable } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import { databaseTimestampNow } from "~/utils/dates";

/** The user's custom stickers that aren't deleted, oldest first. */
export function findAllByUserId(userId: number) {
	return db
		.selectFrom("ChatSticker")
		.select(["ChatSticker.id", "ChatSticker.name", "ChatSticker.fileName"])
		.where("ChatSticker.userId", "=", userId)
		.where("ChatSticker.deletedAt", "is", null)
		.orderBy("ChatSticker.id", "asc")
		.execute();
}

/** Count of the user's custom stickers that aren't deleted. */
export async function countByUserId(userId: number) {
	const result = await db
		.selectFrom("ChatSticker")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.where("ChatSticker.userId", "=", userId)
		.where("ChatSticker.deletedAt", "is", null)
		.executeTakeFirstOrThrow();

	return result.count;
}

/** Returns the new sticker's id. */
export async function insert(
	args: Pick<TablesInsertable["ChatSticker"], "userId" | "fileName" | "name">,
) {
	const { id } = await db
		.insertInto("ChatSticker")
		.values(args)
		.returning("id")
		.executeTakeFirstOrThrow();

	return id;
}

/** Renames one of the logged in user's stickers. Returns `false` when they have no such sticker (not theirs or deleted). */
export async function updateOwnName({
	id,
	name,
}: {
	id: number;
	name: string;
}) {
	const result = await db
		.updateTable("ChatSticker")
		.set({ name })
		.where("ChatSticker.id", "=", id)
		.where("ChatSticker.userId", "=", actorId())
		.where("ChatSticker.deletedAt", "is", null)
		.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}

/**
 * Soft deletes one of the logged in user's stickers: it can't be sent anymore, but its row and
 * file stay so old messages still show it. Returns `false` when they have no such sticker.
 */
export async function deleteOwnById(id: number) {
	const result = await db
		.updateTable("ChatSticker")
		.set({ deletedAt: databaseTimestampNow() })
		.where("ChatSticker.id", "=", id)
		.where("ChatSticker.userId", "=", actorId())
		.where("ChatSticker.deletedAt", "is", null)
		.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}
