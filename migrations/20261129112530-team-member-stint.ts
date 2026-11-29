import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("TeamMemberStint")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("teamId", "integer", (col) =>
				col.notNull().references("AllTeam.id").onDelete("cascade"),
			)
			.addColumn("userId", "integer", (col) =>
				col.notNull().references("User.id").onDelete("cascade"),
			)
			.addColumn("joinedAt", "integer", (col) => col.notNull())
			.addColumn("leftAt", "integer", (col) => col.notNull())
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("team_member_stint_team_id")
			.on("TeamMemberStint")
			.column("teamId")
			.execute();

		await trx.schema
			.createIndex("team_member_stint_user_id")
			.on("TeamMemberStint")
			.column("userId")
			.execute();
	});
}
