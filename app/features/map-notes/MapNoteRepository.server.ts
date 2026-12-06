import type { ExpressionBuilder } from "kysely";
import { db } from "~/db/sql";
import type { DB, Tables } from "~/db/tables";
import { actorId, actorIdOrNull } from "~/features/auth/core/user.server";
import type { StageId } from "~/modules/in-game-lists/types";
import { LimitReachedError } from "~/utils/errors";
import { jsonArrayFrom } from "~/utils/kysely.server";
import { MAP_NOTE } from "./map-notes-constants";

type InsertTabArgs = Pick<
	Tables["MapNoteTab"],
	"stageId" | "mode" | "weapons" | "title" | "text" | "plan"
>;

/**
 * The logged in user's notes with a tab on the stage (in any mode), newest first, each with its
 * tabs on the stage in tab order. At most `MAP_NOTE.MAX_LISTED`.
 */
export function findAllOwnByStageId(stageId: StageId) {
	return db
		.selectFrom("MapNote")
		.select((eb) => [
			"MapNote.id",
			"MapNote.createdAt",
			jsonArrayFrom(
				tabsOfStage(eb, stageId)
					.select([
						"MapNoteTab.id",
						"MapNoteTab.mode",
						"MapNoteTab.weapons",
						"MapNoteTab.title",
						"MapNoteTab.text",
						"MapNoteTab.plan",
					])
					.orderBy("MapNoteTab.position", "asc"),
			).as("tabs"),
		])
		.where("MapNote.authorId", "=", actorId())
		.where((eb) => eb.exists(tabsOfStage(eb, stageId).select("MapNoteTab.id")))
		.orderBy("MapNote.createdAt", "desc")
		.orderBy("MapNote.id", "desc")
		.limit(MAP_NOTE.MAX_LISTED)
		.execute();
}

/** Whether the viewer has a note with a tab on the stage, `false` for an anonymous one. */
export async function existsOwnByStageId(stageId: StageId) {
	const authorId = actorIdOrNull();
	if (authorId === null) return false;

	const row = await db
		.selectFrom("MapNote")
		.select("MapNote.id")
		.where("MapNote.authorId", "=", authorId)
		.where((eb) => eb.exists(tabsOfStage(eb, stageId).select("MapNoteTab.id")))
		.limit(1)
		.executeTakeFirst();

	return Boolean(row);
}

/**
 * Saves the tabs, in this order, as one note of the logged in user (`authorId`), returning its id.
 * Throws `LimitReachedError` (and saves nothing) if they would have more than `MAP_NOTE.MAX_PER_USER` notes.
 */
export function insertOwn(tabs: InsertTabArgs[]) {
	const authorId = actorId();

	return db.transaction().execute(async (trx) => {
		const note = await trx
			.insertInto("MapNote")
			.values({ authorId })
			.returning("MapNote.id")
			.executeTakeFirstOrThrow();

		await trx
			.insertInto("MapNoteTab")
			.values(
				tabs.map((tab, position) => ({
					noteId: note.id,
					position,
					stageId: tab.stageId,
					mode: tab.mode,
					weapons: JSON.stringify(tab.weapons),
					title: tab.title,
					text: tab.text,
					plan: tab.plan,
				})),
			)
			.execute();

		const { count } = await trx
			.selectFrom("MapNote")
			.select((eb) => eb.fn.countAll<number>().as("count"))
			.where("MapNote.authorId", "=", authorId)
			.executeTakeFirstOrThrow();
		if (count > MAP_NOTE.MAX_PER_USER) {
			throw new LimitReachedError("Max amount of map notes reached");
		}

		return note.id;
	});
}

/** Deletes the note with its tabs if it is the logged in user's. */
export function deleteOwnById(id: number) {
	return db
		.deleteFrom("MapNote")
		.where("MapNote.id", "=", id)
		.where("MapNote.authorId", "=", actorId())
		.execute();
}

function tabsOfStage(eb: ExpressionBuilder<DB, "MapNote">, stageId: StageId) {
	return eb
		.selectFrom("MapNoteTab")
		.whereRef("MapNoteTab.noteId", "=", "MapNote.id")
		.where("MapNoteTab.stageId", "=", stageId);
}
