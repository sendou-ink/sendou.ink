import { type Kysely, sql } from "kysely";

/**
 * Generic per day counters (page views per route pattern to begin with), and the visitors already counted towards
 * a counter of distinct users that day.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("DailyCounter")
			.addColumn("day", "text", (col) => col.notNull())
			.addColumn("key", "text", (col) => col.notNull())
			.addColumn("count", "integer", (col) => col.notNull())
			.addPrimaryKeyConstraint("daily_counter_pk", ["day", "key"])
			// every table in this schema is strict
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createTable("DailyCounterVisitor")
			.addColumn("day", "text", (col) => col.notNull())
			.addColumn("key", "text", (col) => col.notNull())
			.addColumn("visitorHash", "text", (col) => col.notNull())
			.addPrimaryKeyConstraint("daily_counter_visitor_pk", [
				"day",
				"key",
				"visitorHash",
			])
			.modifyEnd(sql`strict`)
			.execute();
	});
}
