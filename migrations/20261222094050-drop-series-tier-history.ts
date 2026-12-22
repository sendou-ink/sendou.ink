import type { Kysely } from "kysely";

/** The tentative tier is now worked out from the tiers of the series' finalized tournaments (`tentativeTiers.server.ts`). */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema
		.alterTable("TournamentOrganizationSeries")
		.dropColumn("tierHistory")
		.execute();
}
