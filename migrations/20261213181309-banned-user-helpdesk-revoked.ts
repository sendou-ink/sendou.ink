import type { Kysely } from "kysely";

/**
 * Whether staff took away a banned user's access to the site helpdesk, and when the user's current ban started.
 * `bannedAt` of an ongoing ban is filled in from the ban log where staff logged its start.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema
		.alterTable("User")
		.addColumn("isHelpdeskRevoked", "integer", (col) =>
			col.notNull().defaultTo(0),
		)
		.execute();

	await db.schema.alterTable("User").addColumn("bannedAt", "integer").execute();

	const bannedUsers: Array<{ id: number; banned: number }> = await db
		.selectFrom("User")
		.select(["User.id", "User.banned"])
		.where("User.banned", "!=", 0)
		.where("User.banned", "is not", null)
		.execute();

	for (const user of bannedUsers) {
		const logs: Array<{ banned: number | null; createdAt: number }> = await db
			.selectFrom("BanLog")
			.select(["BanLog.banned", "BanLog.createdAt"])
			.where("BanLog.userId", "=", user.id)
			.orderBy("BanLog.createdAt", "asc")
			.orderBy("BanLog.id", "asc")
			.execute();

		const bannedAt = loggedStartOf(user.banned, logs);
		if (bannedAt === null) continue;

		await db
			.updateTable("User")
			.set({ bannedAt })
			.where("User.id", "=", user.id)
			.execute();
	}
}

function loggedStartOf(
	banned: number,
	logs: Array<{ banned: number | null; createdAt: number }>,
) {
	let start: number | null = null;
	let previous: (typeof logs)[number] | null = null;

	for (const log of logs) {
		if (!log.banned) {
			start = null;
		} else if (
			start === null ||
			(previous?.banned !== 1 && (previous?.banned ?? 0) <= log.createdAt)
		) {
			start = log.createdAt;
		}
		previous = log;
	}

	// an automatic ban is never logged
	return previous?.banned === banned ? start : null;
}
