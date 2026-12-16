import * as R from "remeda";
import { db } from "~/db/sql";

// 3 parameters a row, well under SQLite's limit of variables per statement
const ROWS_PER_INSERT = 1000;

interface DailyCount {
	day: string;
	key: string;
	count: number;
}

interface DailyVisitor {
	day: string;
	key: string;
	visitorHash: string;
}

/**
 * Adds `counts` to the counters of their day, and counts each of `visitors` towards its counter unless the visitor
 * was already counted that day.
 */
export function add({
	counts,
	visitors,
}: {
	counts: DailyCount[];
	visitors: DailyVisitor[];
}) {
	return db.transaction().execute(async (trx) => {
		const totals = new Map<string, DailyCount>();
		const addToTotal = ({ day, key, count }: DailyCount) => {
			const id = `${day}\n${key}`;
			const existing = totals.get(id);
			if (existing) existing.count += count;
			else totals.set(id, { day, key, count });
		};

		for (const count of counts) addToTotal(count);

		for (const chunk of R.chunk(visitors, ROWS_PER_INSERT)) {
			const newVisitors = await trx
				.insertInto("DailyCounterVisitor")
				.values(chunk)
				.onConflict((oc) => oc.doNothing())
				.returning(["day", "key"])
				.execute();

			for (const { day, key } of newVisitors) {
				addToTotal({ day, key, count: 1 });
			}
		}

		for (const chunk of R.chunk(Array.from(totals.values()), ROWS_PER_INSERT)) {
			await trx
				.insertInto("DailyCounter")
				.values(chunk)
				.onConflict((oc) =>
					oc.columns(["day", "key"]).doUpdateSet((eb) => ({
						count: eb("DailyCounter.count", "+", eb.ref("excluded.count")),
					})),
				)
				.execute();
		}
	});
}

/** Deletes the visitors counted on days before `day` (YYYY-MM-DD), they are only needed while their day is going on. */
export function deleteVisitorsBefore(day: string) {
	return db.deleteFrom("DailyCounterVisitor").where("day", "<", day).execute();
}

/**
 * The counters of the day (YYYY-MM-DD), by key.
 * @internal
 */
export async function findCountsByDay(day: string) {
	const rows = await db
		.selectFrom("DailyCounter")
		.select(["key", "count"])
		.where("day", "=", day)
		.execute();

	return Object.fromEntries(rows.map((row) => [row.key, row.count]));
}
