import { sql, type Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB, TablesInsertable } from "~/db/tables";
import { databaseTimestampNow } from "~/utils/dates";
import {
	commonUserSelect,
	concatUserSubmittedImagePrefix,
	jsonObjectFrom,
} from "~/utils/kysely.server";
import {
	IMAGES_TO_VALIDATE_AT_ONCE,
	type ImageUsage,
} from "./upload-constants";

/** Any image's submitter (validated or not) with the tournament whose calendar event uses it as its avatar. */
export function findById(id: number) {
	return db
		.selectFrom("UnvalidatedUserSubmittedImage")
		.leftJoin(
			"CalendarEvent",
			"CalendarEvent.avatarImgId",
			"UnvalidatedUserSubmittedImage.id",
		)
		.select([
			"UnvalidatedUserSubmittedImage.submitterUserId",
			"CalendarEvent.tournamentId",
		])
		.where("UnvalidatedUserSubmittedImage.id", "=", id)
		.executeTakeFirst();
}

/** Deletes an image and its art entry. */
export function deleteById(id: number) {
	return db.transaction().execute(async (trx) => {
		await trx.deleteFrom("Art").where("Art.imgId", "=", id).execute();
		await trx
			.deleteFrom("UnvalidatedUserSubmittedImage")
			.where("id", "=", id)
			.execute();
	});
}

/** Count of the author's unvalidated art images. */
export async function countUnvalidatedArt(authorId: number) {
	const result = await db
		.selectFrom("UnvalidatedUserSubmittedImage")
		.innerJoin("Art", "Art.imgId", "UnvalidatedUserSubmittedImage.id")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.where("UnvalidatedUserSubmittedImage.validatedAt", "is", null)
		.where("Art.authorId", "=", authorId)
		.executeTakeFirstOrThrow();
	return result.count;
}

const unvalidatedImagesBaseQuery = db
	.selectFrom("UnvalidatedUserSubmittedImage")
	.where("UnvalidatedUserSubmittedImage.validatedAt", "is", null)
	.where((eb) =>
		eb.or([
			eb.exists(
				eb
					.selectFrom("Team")
					.select("Team.id")
					.where((innerEb) =>
						innerEb.or([
							innerEb(
								"Team.avatarImgId",
								"=",
								innerEb.ref("UnvalidatedUserSubmittedImage.id"),
							),
							innerEb(
								"Team.bannerImgId",
								"=",
								innerEb.ref("UnvalidatedUserSubmittedImage.id"),
							),
						]),
					),
			),
			eb.exists(
				eb
					.selectFrom("Art")
					.select("Art.id")
					.whereRef("Art.imgId", "=", "UnvalidatedUserSubmittedImage.id"),
			),
			eb.exists(
				eb
					.selectFrom("CalendarEvent")
					.select("CalendarEvent.id")
					.whereRef(
						"CalendarEvent.avatarImgId",
						"=",
						"UnvalidatedUserSubmittedImage.id",
					),
			),
		]),
	);

/** Count of unvalidated images used in teams, art or calendar events. */
export async function countAllUnvalidated() {
	const result = await unvalidatedImagesBaseQuery
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.executeTakeFirstOrThrow();
	return result.count;
}

/** The oldest unvalidated images for admin review, with what each is used for and their submitter (null once deleted). */
export function findAllUnvalidated() {
	return unvalidatedImagesBaseQuery
		.select((eb) => [
			"UnvalidatedUserSubmittedImage.id",
			eb
				.case()
				.when(
					eb.exists(
						eb
							.selectFrom("Art")
							.select("Art.id")
							.whereRef("Art.imgId", "=", "UnvalidatedUserSubmittedImage.id"),
					),
				)
				.then(sql.lit<ImageUsage>("ART"))
				.when(
					eb.exists(
						eb
							.selectFrom("Team")
							.select("Team.id")
							.whereRef(
								"Team.avatarImgId",
								"=",
								"UnvalidatedUserSubmittedImage.id",
							),
					),
				)
				.then(sql.lit<ImageUsage>("TEAM_AVATAR"))
				.when(
					eb.exists(
						eb
							.selectFrom("Team")
							.select("Team.id")
							.whereRef(
								"Team.bannerImgId",
								"=",
								"UnvalidatedUserSubmittedImage.id",
							),
					),
				)
				.then(sql.lit<ImageUsage>("TEAM_BANNER"))
				.when(
					eb.exists(
						eb
							.selectFrom("CalendarEvent")
							.select("CalendarEvent.id")
							.whereRef(
								"CalendarEvent.avatarImgId",
								"=",
								"UnvalidatedUserSubmittedImage.id",
							)
							.where("CalendarEvent.tournamentId", "is not", null),
					),
				)
				.then(sql.lit<ImageUsage>("TOURNAMENT_LOGO"))
				.else(sql.lit<ImageUsage>("EVENT_LOGO"))
				.end()
				.as("usage"),
			concatUserSubmittedImagePrefix(
				eb.ref("UnvalidatedUserSubmittedImage.url"),
			).as("url"),
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((innerEb) => commonUserSelect(innerEb))
					.whereRef(
						"User.id",
						"=",
						"UnvalidatedUserSubmittedImage.submitterUserId",
					),
			).as("submitter"),
		])
		.orderBy("UnvalidatedUserSubmittedImage.id", "asc")
		.limit(IMAGES_TO_VALIDATE_AT_ONCE)
		.execute();
}

/** Count of the user's unvalidated images connected to a team, art or event (orphans excluded); gates `image()` uploads. */
export async function countUnvalidatedBySubmitterUserId(userId: number) {
	const result = await unvalidatedImagesBaseQuery
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.where("UnvalidatedUserSubmittedImage.submitterUserId", "=", userId)
		.executeTakeFirstOrThrow();
	return result.count;
}

/** Marks an image as validated. */
export function validateById(id: number) {
	return db
		.updateTable("UnvalidatedUserSubmittedImage")
		.set({ validatedAt: databaseTimestampNow() })
		.where("id", "=", id)
		.execute();
}

/** Inserts an unvalidated image row without an owner. Returns the inserted row. */
export function insert(
	args: TablesInsertable["UnvalidatedUserSubmittedImage"],
	trx?: Transaction<DB>,
) {
	const executor = trx ?? db;

	return executor
		.insertInto("UnvalidatedUserSubmittedImage")
		.values(args)
		.returningAll()
		.executeTakeFirstOrThrow();
}
