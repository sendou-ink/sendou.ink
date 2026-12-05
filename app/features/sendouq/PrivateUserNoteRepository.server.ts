import { db } from "~/db/sql";
import type { Tables, TablesInsertable } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import { databaseTimestampNow } from "~/utils/dates";

export function upsertOwnNote(
	args: Omit<TablesInsertable["PrivateUserNote"], "authorId">,
) {
	const authorId = actorId();
	return db
		.insertInto("PrivateUserNote")
		.values({
			authorId,
			targetId: args.targetId,
			sentiment: args.sentiment,
			text: args.text,
		})
		.onConflict((oc) =>
			oc.columns(["authorId", "targetId"]).doUpdateSet({
				sentiment: args.sentiment,
				text: args.text,
				updatedAt: databaseTimestampNow(),
			}),
		)
		.execute();
}

export function deleteOwnNoteById(targetId: number) {
	return db
		.deleteFrom("PrivateUserNote")
		.where("authorId", "=", actorId())
		.where("targetId", "=", targetId)
		.execute();
}

/** The sentiment of each note `authorId` wrote about one of `targetIds`, keyed by target user id. */
export async function findSentimentsByTargetIds({
	authorId,
	targetIds,
}: {
	authorId: number;
	targetIds: number[];
}): Promise<Map<number, Tables["PrivateUserNote"]["sentiment"]>> {
	if (targetIds.length === 0) return new Map();

	const rows = await db
		.selectFrom("PrivateUserNote")
		.select(["PrivateUserNote.targetId", "PrivateUserNote.sentiment"])
		.where("PrivateUserNote.authorId", "=", authorId)
		.where("PrivateUserNote.targetId", "in", targetIds)
		.execute();

	return new Map(rows.map((row) => [row.targetId, row.sentiment]));
}
