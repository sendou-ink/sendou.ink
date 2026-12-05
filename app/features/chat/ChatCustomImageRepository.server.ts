import * as R from "remeda";
import { db } from "~/db/sql";
import type { ChatCustomImageKind, TablesInsertable } from "~/db/tables";
import * as ModAuditLogRepository from "~/features/admin/ModAuditLogRepository.server";
import { actorId } from "~/features/auth/core/user.server";
import { databaseTimestampNow } from "~/utils/dates";
import { commonUserJsonObject, userIsSupporter } from "~/utils/kysely.server";
import type { MessageCustomSticker } from "./chat-types";
import * as Stickers from "./core/Stickers";

/** The user's custom stickers or emotes that aren't deleted, oldest first. */
export function findAllByUserId({
	userId,
	kind,
}: {
	userId: number;
	kind: ChatCustomImageKind;
}) {
	return db
		.selectFrom("ChatCustomImage")
		.select([
			"ChatCustomImage.id",
			"ChatCustomImage.name",
			"ChatCustomImage.fileName",
		])
		.where("ChatCustomImage.userId", "=", userId)
		.where("ChatCustomImage.kind", "=", kind)
		.where("ChatCustomImage.deletedAt", "is", null)
		.orderBy("ChatCustomImage.id", "asc")
		.execute();
}

/** Count of the user's custom stickers or emotes that aren't deleted. */
export async function countByUserId({
	userId,
	kind,
}: {
	userId: number;
	kind: ChatCustomImageKind;
}) {
	const result = await db
		.selectFrom("ChatCustomImage")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.where("ChatCustomImage.userId", "=", userId)
		.where("ChatCustomImage.kind", "=", kind)
		.where("ChatCustomImage.deletedAt", "is", null)
		.executeTakeFirstOrThrow();

	return result.count;
}

/** Whether another of the user's emotes that isn't deleted already has the name (`exceptId` is the one being renamed). */
export async function isEmoteNameTaken({
	userId,
	name,
	exceptId,
}: {
	userId: number;
	name: string;
	exceptId?: number;
}) {
	let query = db
		.selectFrom("ChatCustomImage")
		.select("ChatCustomImage.id")
		.where("ChatCustomImage.userId", "=", userId)
		.where("ChatCustomImage.kind", "=", "EMOTE")
		.where("ChatCustomImage.name", "=", name)
		.where("ChatCustomImage.deletedAt", "is", null);
	if (exceptId !== undefined) {
		query = query.where("ChatCustomImage.id", "!=", exceptId);
	}

	return Boolean(await query.executeTakeFirst());
}

/** One sticker or emote with its owner, deleted or not, for moderators. */
export function findByIdWithOwner(id: number) {
	return db
		.selectFrom("ChatCustomImage")
		.innerJoin("User", "User.id", "ChatCustomImage.userId")
		.select((eb) => [
			"ChatCustomImage.id",
			"ChatCustomImage.kind",
			"ChatCustomImage.name",
			"ChatCustomImage.fileName",
			"ChatCustomImage.createdAt",
			"ChatCustomImage.deletedAt",
			"ChatCustomImage.moderatorRemovedAt",
			commonUserJsonObject(eb).as("owner"),
		])
		.where("ChatCustomImage.id", "=", id)
		.executeTakeFirst();
}

/** Whether the logged in user may put the sticker or emote in a message: it is theirs, not deleted, and they are a supporter. */
export async function isSendableByActor({
	id,
	kind,
}: {
	id: number;
	kind: ChatCustomImageKind;
}) {
	const row = await db
		.selectFrom("ChatCustomImage")
		.innerJoin("User", "User.id", "ChatCustomImage.userId")
		.select("ChatCustomImage.id")
		.where("ChatCustomImage.id", "=", id)
		.where("ChatCustomImage.kind", "=", kind)
		.where("ChatCustomImage.userId", "=", actorId())
		.where("ChatCustomImage.deletedAt", "is", null)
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
		.selectFrom("ChatCustomImage")
		.select([
			"ChatCustomImage.id",
			"ChatCustomImage.name",
			"ChatCustomImage.fileName",
			"ChatCustomImage.moderatorRemovedAt",
		])
		.where("ChatCustomImage.id", "in", ids)
		.where("ChatCustomImage.kind", "=", "STICKER")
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

/** Returns the new sticker's or emote's id. */
export async function insert(
	args: Pick<
		TablesInsertable["ChatCustomImage"],
		"userId" | "kind" | "fileName" | "name"
	>,
) {
	const { id } = await db
		.insertInto("ChatCustomImage")
		.values(args)
		.returning("id")
		.executeTakeFirstOrThrow();

	return id;
}

/** Renames one of the logged in user's stickers or emotes. Returns `false` when they have no such sticker or emote (not theirs, deleted or of the other kind). */
export async function updateOwnName({
	id,
	kind,
	name,
}: {
	id: number;
	kind: ChatCustomImageKind;
	name: string;
}) {
	const result = await db
		.updateTable("ChatCustomImage")
		.set({ name })
		.where("ChatCustomImage.id", "=", id)
		.where("ChatCustomImage.kind", "=", kind)
		.where("ChatCustomImage.userId", "=", actorId())
		.where("ChatCustomImage.deletedAt", "is", null)
		.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}

/**
 * Soft deletes one of the logged in user's stickers or emotes: it can't be sent anymore, but its row and
 * file stay so old messages still show it. Returns `false` when they have no such sticker or emote.
 */
export async function deleteOwnById({
	id,
	kind,
}: {
	id: number;
	kind: ChatCustomImageKind;
}) {
	const result = await db
		.updateTable("ChatCustomImage")
		.set({ deletedAt: databaseTimestampNow() })
		.where("ChatCustomImage.id", "=", id)
		.where("ChatCustomImage.kind", "=", kind)
		.where("ChatCustomImage.userId", "=", actorId())
		.where("ChatCustomImage.deletedAt", "is", null)
		.executeTakeFirst();

	return result.numUpdatedRows > 0n;
}

/**
 * A moderator's removal of a sticker or emote: unlike the owner's delete, old messages stop showing it too.
 * Logged in the mod audit log as the logged in user. Returns the file name for the caller to delete the
 * file, `null` when there is no such sticker or emote or it was already removed.
 */
export function removeByModerator(id: number) {
	return db.transaction().execute(async (trx) => {
		const image = await trx
			.selectFrom("ChatCustomImage")
			.select([
				"ChatCustomImage.kind",
				"ChatCustomImage.name",
				"ChatCustomImage.fileName",
				"ChatCustomImage.userId",
				"ChatCustomImage.deletedAt",
			])
			.where("ChatCustomImage.id", "=", id)
			.where("ChatCustomImage.moderatorRemovedAt", "is", null)
			.executeTakeFirst();
		if (!image) return null;

		const now = databaseTimestampNow();
		await trx
			.updateTable("ChatCustomImage")
			.set({ deletedAt: image.deletedAt ?? now, moderatorRemovedAt: now })
			.where("ChatCustomImage.id", "=", id)
			.execute();

		await ModAuditLogRepository.insert(
			{
				type: "CHAT_CUSTOM_IMAGE_REMOVED",
				text: `Removed custom chat ${image.kind === "EMOTE" ? "emote" : "sticker"} ${id} "${image.name}" of user ${image.userId}`,
			},
			trx,
		);

		return image.fileName;
	});
}
