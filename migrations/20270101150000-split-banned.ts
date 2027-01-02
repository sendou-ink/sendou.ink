import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		for (const table of ["User", "BanLog"]) {
			await sql`alter table ${sql.table(table)} add column "isBannedPermanently" integer default 0 not null`.execute(
				trx,
			);
			await sql`alter table ${sql.table(table)} add column "bannedUntil" integer`.execute(
				trx,
			);
			await sql`update ${sql.table(table)} set "isBannedPermanently" = 1 where "banned" = 1`.execute(
				trx,
			);
			await sql`update ${sql.table(table)} set "bannedUntil" = "banned" where "banned" > 1`.execute(
				trx,
			);
			await sql`alter table ${sql.table(table)} drop column "banned"`.execute(
				trx,
			);
		}
	});
}
