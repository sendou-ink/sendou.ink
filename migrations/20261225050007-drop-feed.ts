import type { Kysely } from "kysely";

const FEED_TABLES = [
	"FeedEvent",
	"FeedIndexerCursor",
	"FeedFeedback",
	"FeedComment",
	"FeedReaction",
];

/** The feed was removed, everyone gets the same front page. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		for (const table of FEED_TABLES) {
			await trx.schema.dropTable(table).ifExists().execute();
		}
	});
}
