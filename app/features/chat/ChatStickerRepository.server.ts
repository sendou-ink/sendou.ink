import * as R from "remeda";
import { db } from "~/db/sql";
import type { TablesInsertable } from "~/db/tables";
import * as ModAuditLogRepository from "~/features/admin/ModAuditLogRepository.server";
import { actorId } from "~/features/auth/core/user.server";
import { databaseTimestampNow } from "~/utils/dates";
import { commonUserJsonObject, userIsSupporter } from "~/utils/kysely.server";
import type { MessageCustomSticker } from "./chat-types";
import * as Stickers from "./core/Stickers";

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

/** One sticker with its owner, deleted or not, for moderators. */
export function findByIdWithOwner(id: number) {
	return db
		.selectFrom("ChatSticker")
		.innerJoin("User", "User.id", "ChatSticker.userId")
		.select((eb) => [
			"ChatSticker.id",
			"ChatSticker.name",
			"ChatSticker.fileName",
			"ChatSticker.createdAt",
			"ChatSticker.deletedAt",
			"ChatSticker.moderatorRemovedAt",
			commonUserJsonObject(eb).as("owner"),
		])
		.where("ChatSticker.id", "=", id)
		.executeTakeFirst();
}

/** Whether the logged in user may put the sticker in a message: it is theirs, not deleted, and they are a supporter. */
export async function isSendableByActor(id: number) {
	const row = await db
		.selectFrom("ChatSticker")
		.innerJoin("User", "User.id", "ChatSticker.userId")
		.select("ChatSticker.id")
		.where("ChatSticker.id", "=", id)
		.where("ChatSticker.userId", "=", actorId())
		.where("ChatSticker.deletedAt", "is", null)
		.where(userIsSupporter)
		.executeTakeFirst();

	return Boolean(row);
}

/**
 * The messages with their custom sticker resolved as `customSticker`, also when its owner deleted it,
 * so history keeps showing it. One a moderator removed comes without its name and file.
 */
export async function withCustomStickers<T extends { contents: string | null }>(
	messages: T[],
): Promise<Array<T & { customSticker?: MessageCustomSticker }>> {
	const stickerIdOf = (message: T) =>
		message.contents === null
			? null
			: Stickers.customStickerId(message.contents);
	const ids = R.unique(
		messages.map(stickerIdOf).filter((id): id is number => id !== null),
	);
	if (ids.length === 0) return messages;

	const rows = await db
		.selectFrom("ChatSticker")
		.select([
			"ChatSticker.id",
			"ChatSticker.name",
			"ChatSticker.fileName",
			"ChatSticker.moderatorRemovedAt",
		])
		.where("ChatSticker.id", "in", ids)
		.execute();
	const stickersById = new Map(
		rows.map((row): [number, MessageCustomSticker] => [
			row.id,
			row.moderatorRemovedAt === null
				? { id: row.id, name: row.name, fileName: row.fileName, removed: false }
				: { id: row.id, removed: true },
		]),
	);

	return messages.map((message) => {
		const id = stickerIdOf(message);
		const customSticker = id === null ? undefined : stickersById.get(id);

		return customSticker ? { ...message, customSticker } : message;
	});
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

/**
 * A moderator's removal: unlike the owner's delete, old messages stop showing the sticker too. Logged in
 * the mod audit log as the logged in user. Returns the file name for the caller to delete the file,
 * `null` when there is no such sticker or it was already removed.
 */
export function removeByModerator(id: number) {
	return db.transaction().execute(async (trx) => {
		const sticker = await trx
			.selectFrom("ChatSticker")
			.select([
				"ChatSticker.name",
				"ChatSticker.fileName",
				"ChatSticker.userId",
				"ChatSticker.deletedAt",
			])
			.where("ChatSticker.id", "=", id)
			.where("ChatSticker.moderatorRemovedAt", "is", null)
			.executeTakeFirst();
		if (!sticker) return null;

		const now = databaseTimestampNow();
		await trx
			.updateTable("ChatSticker")
			.set({ deletedAt: sticker.deletedAt ?? now, moderatorRemovedAt: now })
			.where("ChatSticker.id", "=", id)
			.execute();

		await ModAuditLogRepository.insert(
			{
				type: "CHAT_STICKER_REMOVED",
				text: `Removed custom chat sticker ${id} "${sticker.name}" of user ${sticker.userId}`,
			},
			trx,
		);

		return sticker.fileName;
	});
}
