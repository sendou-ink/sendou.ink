import { type Kysely, sql } from "kysely";

/**
 * Log of the actions site staff took (bans, mod notes, roles given...) for the mod log on `/admin`.
 * Backfilled from what earlier actions left behind: bans & unbans, mod notes, friend codes set by
 * someone else than the user, and the chat custom image removals logged in `ModAuditLog`.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("ModActionLog")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("type", "text", (col) => col.notNull())
			.addColumn("actorUserId", "integer", (col) =>
				col.notNull().references("User.id").onDelete("cascade"),
			)
			.addColumn("targetUserId", "integer", (col) =>
				col.references("User.id").onDelete("cascade"),
			)
			.addColumn("metadata", "text")
			.addColumn("createdAt", "integer", (col) =>
				col.notNull().defaultTo(sql`(strftime('%s', 'now'))`),
			)
			// every table in this schema is strict
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("mod_action_log_created_at")
			.on("ModActionLog")
			.column("createdAt")
			.execute();
		await trx.schema
			.createIndex("mod_action_log_actor_user_id")
			.on("ModActionLog")
			.column("actorUserId")
			.execute();
		await trx.schema
			.createIndex("mod_action_log_target_user_id")
			.on("ModActionLog")
			.column("targetUserId")
			.execute();

		await sql`
			insert into "ModActionLog" ("type", "actorUserId", "targetUserId", "metadata", "createdAt")
			select
				case when coalesce("banned", 0) = 0 then 'UNBAN_USER' else 'BAN_USER' end,
				"bannedByUserId",
				"userId",
				case when coalesce("banned", 0) = 0 then null else json_object(
					'reason', "bannedReason",
					'expiresAt', case when "banned" = 1 then null else "banned" end
				) end,
				"createdAt"
			from "BanLog"
		`.execute(trx);

		await sql`
			insert into "ModActionLog" ("type", "actorUserId", "targetUserId", "metadata", "createdAt")
			select 'ADD_MOD_NOTE', "authorId", "userId", json_object('text', "text"), "createdAt"
			from "ModNote"
		`.execute(trx);

		await sql`
			insert into "ModActionLog" ("type", "actorUserId", "targetUserId", "metadata", "createdAt")
			select 'UPDATE_FRIEND_CODE', "submitterUserId", "userId", json_object('friendCode', "friendCode"), "createdAt"
			from "UserFriendCode"
			where "submitterUserId" != "userId"
		`.execute(trx);

		await sql`
			insert into "ModActionLog" ("type", "actorUserId", "targetUserId", "metadata", "createdAt")
			select
				'REMOVE_CHAT_CUSTOM_IMAGE',
				"ModAuditLog"."userId",
				"User"."id",
				json_object('text', "ModAuditLog"."text"),
				"ModAuditLog"."createdAt"
			from "ModAuditLog"
			left join "User" on "User"."id" = cast(substr("ModAuditLog"."text", instr("ModAuditLog"."text", ' of user ') + 9) as integer)
			where "ModAuditLog"."type" = 'CHAT_CUSTOM_IMAGE_REMOVED'
		`.execute(trx);

		await sql`delete from "ModAuditLog" where "type" = 'CHAT_CUSTOM_IMAGE_REMOVED'`.execute(
			trx,
		);
	});
}
