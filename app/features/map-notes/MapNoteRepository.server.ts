import type { ExpressionBuilder } from "kysely";
import { db } from "~/db/sql";
import type { DB, Tables } from "~/db/tables";
import { actorId, actorIdOrNull } from "~/features/auth/core/user.server";
import type { StageId } from "~/modules/in-game-lists/types";
import { LimitReachedError } from "~/utils/errors";
import { commonUserJsonObject, jsonArrayFrom } from "~/utils/kysely.server";
import type * as MapNote from "./core/MapNote";
import { MAP_NOTE } from "./map-notes-constants";

type InsertTabArgs = Pick<
	Tables["MapNoteTab"],
	"stageId" | "mode" | "weapons" | "title" | "text" | "plan"
>;

/**
 * The notes with a tab on the stage (in any mode) the logged in user sees: their own and those shared
 * with a team they are a member of. Newest first, each with its tabs on the stage in tab order. At
 * most `MAP_NOTE.MAX_LISTED`.
 */
export function findAllVisibleByStageId(stageId: StageId) {
	const viewerId = actorId();

	return db
		.selectFrom("MapNote")
		.innerJoin("User", "User.id", "MapNote.authorId")
		.leftJoin("Team", "Team.id", "MapNote.teamId")
		.select((eb) => [
			"MapNote.id",
			"MapNote.createdAt",
			"MapNote.visibility",
			"Team.name as teamName",
			commonUserJsonObject(eb).as("author"),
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
		.where((eb) => visibleTo(eb, viewerId))
		.where((eb) => eb.exists(tabsOfStage(eb, stageId).select("MapNoteTab.id")))
		.orderBy("MapNote.createdAt", "desc")
		.orderBy("MapNote.id", "desc")
		.limit(MAP_NOTE.MAX_LISTED)
		.execute();
}

/** Whether the viewer sees a note with a tab on the stage (see `findAllVisibleByStageId`), `false` for an anonymous one. */
export async function existsVisibleByStageId(stageId: StageId) {
	const viewerId = actorIdOrNull();
	if (viewerId === null) return false;

	const row = await db
		.selectFrom("MapNote")
		.select("MapNote.id")
		.where((eb) => visibleTo(eb, viewerId))
		.where((eb) => eb.exists(tabsOfStage(eb, stageId).select("MapNoteTab.id")))
		.limit(1)
		.executeTakeFirst();

	return Boolean(row);
}

/** The stages of `stageIds` the viewer sees a note with a tab on (see `existsVisibleByStageId`), none for an anonymous one. */
export async function findVisibleStageIds(stageIds: StageId[]) {
	const viewerId = actorIdOrNull();
	if (viewerId === null || stageIds.length === 0) return [];

	const rows = await db
		.selectFrom("MapNoteTab")
		.select("MapNoteTab.stageId")
		.distinct()
		.where("MapNoteTab.stageId", "in", stageIds)
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("MapNote")
					.select("MapNote.id")
					.whereRef("MapNote.id", "=", "MapNoteTab.noteId")
					.where((noteEb) => visibleTo(noteEb, viewerId)),
			),
		)
		.execute();

	return rows.map((row) => row.stageId);
}

/**
 * Saves the tabs, in this order, as one note of the logged in user (`authorId`) seen by whom `visibility` says,
 * returning its id. Throws `LimitReachedError` (and saves nothing) if they would have more than
 * `MAP_NOTE.MAX_PER_USER` notes.
 */
export function insertOwn(
	tabs: InsertTabArgs[],
	visibility: MapNote.Visibility,
) {
	const authorId = actorId();

	return db.transaction().execute(async (trx) => {
		const note = await trx
			.insertInto("MapNote")
			.values({
				authorId,
				visibility: visibility.type,
				teamId: visibility.type === "TEAM" ? visibility.teamId : null,
			})
			.returning("MapNote.id")
			.executeTakeFirstOrThrow();

		await trx
			.insertInto("MapNoteTab")
			.values(
				tabs.map((tab, position) => ({
					...tab,
					noteId: note.id,
					position,
					weapons: JSON.stringify(tab.weapons),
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

function visibleTo(eb: ExpressionBuilder<DB, "MapNote">, viewerId: number) {
	return eb.or([
		eb("MapNote.authorId", "=", viewerId),
		eb.and([
			eb("MapNote.visibility", "=", "TEAM"),
			eb(
				"MapNote.teamId",
				"in",
				eb
					.selectFrom("TeamMemberWithSecondary")
					.select("TeamMemberWithSecondary.teamId")
					.where("TeamMemberWithSecondary.userId", "=", viewerId),
			),
		]),
	]);
}

function tabsOfStage(eb: ExpressionBuilder<DB, "MapNote">, stageId: StageId) {
	return eb
		.selectFrom("MapNoteTab")
		.whereRef("MapNoteTab.noteId", "=", "MapNote.id")
		.where("MapNoteTab.stageId", "=", stageId);
}
