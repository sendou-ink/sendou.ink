import { type Kysely, sql } from "kysely";

/**
 * Case-insensitive indexes for the user search of 1-2 character queries, which the trigram index
 * can't serve: their exact and prefix `LIKE` matches become index range searches instead of a scan
 * over every user.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		for (const [column, name] of [
			["username", "user_username_nocase"],
			["inGameName", "user_in_game_name_nocase"],
			["discordUniqueName", "user_discord_unique_name_nocase"],
		] as const) {
			await trx.schema
				.createIndex(name)
				.on("User")
				.columns([sql`${sql.ref(column)} collate nocase`])
				.execute();
		}
	});
}
