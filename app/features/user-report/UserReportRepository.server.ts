import { subMonths, subYears } from "date-fns";
import { db } from "~/db/sql";
import type { TablesInsertable } from "~/db/tables";
import * as Seasons from "~/features/mmr/core/Seasons";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import { commonUserSelect, jsonObjectFrom } from "~/utils/kysely.server";

/** Inserts, or overwrites the pair's existing report (bumping `createdAt`). Returns whether it was an update. */
export function upsert(
	args: Omit<TablesInsertable["UserReport"], "createdAt">,
) {
	return db.transaction().execute(async (trx) => {
		const existing = await trx
			.selectFrom("UserReport")
			.select("id")
			.where("reportedUserId", "=", args.reportedUserId)
			.where("reporterUserId", "=", args.reporterUserId)
			.executeTakeFirst();

		const { id } = await trx
			.insertInto("UserReport")
			.values(args)
			.onConflict((oc) =>
				oc.columns(["reportedUserId", "reporterUserId"]).doUpdateSet({
					category: args.category,
					description: args.description,
					matchId: args.matchId,
					createdAt: databaseTimestampNow(),
				}),
			)
			.returning("id")
			.executeTakeFirstOrThrow();

		return { id, isUpdate: Boolean(existing) };
	});
}

/** Reports against the user in the last month and in the last year. */
export async function countRecentByReportedUserId(reportedUserId: number) {
	const monthAgo = dateToDatabaseTimestamp(subMonths(new Date(), 1));
	const yearAgo = dateToDatabaseTimestamp(subYears(new Date(), 1));

	const row = await db
		.selectFrom("UserReport")
		.select((eb) => [
			eb.fn
				.countAll<number>()
				.filterWhere("createdAt", ">=", monthAgo)
				.as("lastMonth"),
			eb.fn.countAll<number>().as("lastYear"),
		])
		.where("reportedUserId", "=", reportedUserId)
		.where("createdAt", ">=", yearAgo)
		.executeTakeFirstOrThrow();

	return { lastMonth: row.lastMonth, lastYear: row.lastYear };
}

/** Reports against the user, newest first, with reporter info. */
export function findAllByReportedUserId(reportedUserId: number) {
	return db
		.selectFrom("UserReport")
		.innerJoin("User", "User.id", "UserReport.reporterUserId")
		.select([
			"UserReport.id",
			"UserReport.category",
			"UserReport.description",
			"UserReport.matchId",
			"UserReport.createdAt",
			"UserReport.reporterUserId",
			"User.username as reporterUsername",
			"User.customUrl as reporterCustomUrl",
		])
		.where("UserReport.reportedUserId", "=", reportedUserId)
		.orderBy("UserReport.createdAt", "desc")
		.execute();
}

/**
 * The users reported most in the season (by when the report was last written), most first,
 * each with the latest of those reports.
 */
export function findTopReportedUsers({
	season,
	limit,
}: {
	season: number;
	limit: number;
}) {
	const { starts, ends } = Seasons.nthToReportingDateRange(season);
	const startsAt = dateToDatabaseTimestamp(starts);
	const endsAt = dateToDatabaseTimestamp(ends);

	return db
		.selectFrom("UserReport")
		.innerJoin("User", "User.id", "UserReport.reportedUserId")
		.select((eb) => [
			...commonUserSelect(eb),
			eb.fn.countAll<number>().as("reportCount"),
			jsonObjectFrom(
				eb
					.selectFrom("UserReport as Latest")
					.select(["Latest.category", "Latest.description", "Latest.createdAt"])
					.whereRef("Latest.reportedUserId", "=", "UserReport.reportedUserId")
					.where("Latest.createdAt", ">=", startsAt)
					.where("Latest.createdAt", "<=", endsAt)
					.orderBy("Latest.createdAt", "desc")
					.orderBy("Latest.id", "desc")
					.limit(1),
			)
				.$notNull()
				.as("latestReport"),
		])
		.where("UserReport.createdAt", ">=", startsAt)
		.where("UserReport.createdAt", "<=", endsAt)
		.groupBy("UserReport.reportedUserId")
		.orderBy("reportCount", "desc")
		.orderBy((eb) => eb.fn.max("UserReport.createdAt"), "desc")
		.limit(limit)
		.execute();
}

/** The latest reports (by when they were last written) with their reporter and reported user. */
export function findRecent(limit: number) {
	return db
		.selectFrom("UserReport")
		.select((eb) => [
			"UserReport.id",
			"UserReport.category",
			"UserReport.description",
			"UserReport.matchId",
			"UserReport.createdAt",
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((innerEb) => commonUserSelect(innerEb))
					.whereRef("User.id", "=", "UserReport.reporterUserId"),
			)
				.$notNull()
				.as("reporter"),
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((innerEb) => commonUserSelect(innerEb))
					.whereRef("User.id", "=", "UserReport.reportedUserId"),
			)
				.$notNull()
				.as("reported"),
		])
		.orderBy("UserReport.createdAt", "desc")
		.orderBy("UserReport.id", "desc")
		.limit(limit)
		.execute();
}
