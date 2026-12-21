import { type Kysely, sql } from "kysely";

const PATTERN_FIXES = [
	["/associations/associations/new", "/associations/new"],
	["/plus/suggestions/plus/suggestions/new", "/plus/suggestions/new"],
	[
		"/plus/suggestions/plus/suggestions/comment/:tier/:userId",
		"/plus/suggestions/comment/:tier/:userId",
	],
] as const;

const KEY_PREFIXES = ["page-views:", "page-users:"] as const;

/**
 * Page view counters of routes nested with an absolute path were keyed with the parent's path twice
 * (`page-views:/associations/associations/new`). Moves them to the corrected keys.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		for (const [doubledPattern, pattern] of PATTERN_FIXES) {
			for (const keyPrefix of KEY_PREFIXES) {
				const doubledKey = `${keyPrefix}${doubledPattern}`;
				const key = `${keyPrefix}${pattern}`;

				await sql`
					insert into "DailyCounter" ("day", "key", "count")
					select "day", ${key}, "count" from "DailyCounter" where "key" = ${doubledKey}
					on conflict ("day", "key") do update set "count" = "count" + excluded."count"
				`.execute(trx);
				await trx
					.deleteFrom("DailyCounter")
					.where("key", "=", doubledKey)
					.execute();

				await sql`
					update or ignore "DailyCounterVisitor" set "key" = ${key} where "key" = ${doubledKey}
				`.execute(trx);
				await trx
					.deleteFrom("DailyCounterVisitor")
					.where("key", "=", doubledKey)
					.execute();
			}
		}
	});
}
