import type { Kysely } from "kysely";

/**
 * 0.7M rows of ability point sums per build, now summed from `Build.abilitiesSignature` which holds the same numbers.
 * No query looks builds up by their signature, so its index goes too.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema.dropTable("BuildAbilitySum").ifExists().execute();
	await db.schema.dropIndex("build_abilities_signature").ifExists().execute();
}
