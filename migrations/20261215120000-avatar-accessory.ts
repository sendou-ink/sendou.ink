import { type Kysely, sql } from "kysely";

/**
 * A seasonal accessory (e.g. a Santa hat) worn on the user's avatar: its placement and the
 * composited avatar image shown instead of the plain avatar until `expiresAt`. `baseImgId` is the
 * avatar image it was drawn on, set to null when that image is replaced so the stale composite stops
 * showing but the placement is kept.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("UserAvatarAccessory")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("userId", "integer", (col) =>
				col.notNull().unique().references("User.id").onDelete("cascade"),
			)
			.addColumn("accessory", "text", (col) => col.notNull())
			.addColumn("placement", "text", (col) => col.notNull())
			.addColumn("imgId", "integer", (col) =>
				col
					.notNull()
					.references("UnvalidatedUserSubmittedImage.id")
					.onDelete("cascade"),
			)
			.addColumn("baseImgId", "integer", (col) =>
				col.references("UnvalidatedUserSubmittedImage.id").onDelete("set null"),
			)
			.addColumn("expiresAt", "integer", (col) => col.notNull())
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("user_avatar_accessory_img_id")
			.on("UserAvatarAccessory")
			.column("imgId")
			.execute();
		await trx.schema
			.createIndex("user_avatar_accessory_base_img_id")
			.on("UserAvatarAccessory")
			.column("baseImgId")
			.execute();
	});
}
