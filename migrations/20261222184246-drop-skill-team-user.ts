import type { Kysely } from "kysely";

/** 1M rows linking team ratings to their players, who are now read from `Skill.identifier` which holds the same user ids. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema.dropTable("SkillTeamUser").ifExists().execute();
}
