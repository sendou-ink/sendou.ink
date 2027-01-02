import { type RawBuilder, sql } from "kysely";
import { db } from "~/db/sql";
import type { Tables } from "~/db/tables";

type BackdatableTable = {
	[T in keyof Tables]: "id" extends keyof Tables[T] ? T : never;
}[keyof Tables];

/** The only columns `backdate` may touch. */
type TimestampColumn<T extends BackdatableTable> = Extract<
	keyof Tables[T],
	`${string}At`
>;

/** Moves a row's timestamps into the past, since every production write stamps *now*. */
export async function backdate<T extends BackdatableTable>(
	table: T,
	id: number,
	timestamps: Partial<Record<TimestampColumn<T>, Date | Temporal.Instant>>,
) {
	const assignments: RawBuilder<unknown>[] = [];

	for (const [column, value] of Object.entries(timestamps)) {
		const time = value as Date | Temporal.Instant | undefined;
		// callers pass their own optional times through unfiltered
		if (!time) continue;

		assignments.push(
			sql`${sql.ref(column)} = ${time instanceof Date ? time.toTemporalInstant() : time}`,
		);
	}

	if (assignments.length === 0) return;

	await sql`update ${sql.table(table)} set ${sql.join(assignments)} where "id" = ${id}`.execute(
		db,
	);
}
