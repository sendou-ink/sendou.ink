import type { ExpressionBuilder, Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { commonUserSelect, jsonObjectFrom } from "~/utils/kysely.server";
import type { ModActionLogEntry, ModActionRole } from "./admin-constants";

interface Period {
	start: Date;
	/** Exclusive, `null` = no end. */
	end: Date | null;
}

/** Logs an action the acting user (staff) took, in the caller's transaction if given. */
export function insert(
	{ type, targetUserId, metadata }: ModActionLogEntry,
	trx?: Transaction<DB>,
) {
	return (trx ?? db)
		.insertInto("ModActionLog")
		.values({
			type,
			targetUserId,
			actorUserId: actorId(),
			metadata: metadata ? JSON.stringify(metadata) : null,
		})
		.returning("id")
		.executeTakeFirstOrThrow();
}

/** Logs the acting user (staff) giving the user a role. */
export function insertRoleGiven({
	userId,
	role,
}: {
	userId: number;
	role: ModActionRole;
}) {
	return insert({
		type: "GIVE_ROLE",
		targetUserId: userId,
		metadata: { role },
	});
}

/** A page of the entries logged during the period, newest first, with who took the action and on whom. */
export function findByPeriod({
	period,
	limit,
	offset,
}: {
	period: Period;
	limit: number;
	offset: number;
}) {
	return db
		.selectFrom("ModActionLog")
		.select((eb) => [
			"ModActionLog.id",
			"ModActionLog.type",
			"ModActionLog.metadata",
			"ModActionLog.createdAt",
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("User.id", "=", "ModActionLog.actorUserId"),
			).as("actor"),
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("User.id", "=", "ModActionLog.targetUserId"),
			).as("target"),
		])
		.where((eb) => inPeriod(eb, period))
		.orderBy("ModActionLog.createdAt", "desc")
		.orderBy("ModActionLog.id", "desc")
		.limit(limit)
		.offset(offset)
		.execute();
}

/** Entry count of the period, for paginating {@link findByPeriod}. */
export async function countByPeriod(period: Period) {
	const row = await db
		.selectFrom("ModActionLog")
		.select((eb) => eb.fn.countAll<number>().as("count"))
		.where((eb) => inPeriod(eb, period))
		.executeTakeFirstOrThrow();

	return row.count;
}

/** When the oldest entry was logged, `null` when there are none. */
export async function findEarliestCreatedAt() {
	const row = await db
		.selectFrom("ModActionLog")
		.select("ModActionLog.createdAt")
		.orderBy("ModActionLog.createdAt", "asc")
		.limit(1)
		.executeTakeFirst();

	return row?.createdAt ?? null;
}

function inPeriod(eb: ExpressionBuilder<DB, "ModActionLog">, period: Period) {
	const start = eb(
		"ModActionLog.createdAt",
		">=",
		dateToDatabaseTimestamp(period.start),
	);
	if (!period.end) return start;

	return eb.and([
		start,
		eb("ModActionLog.createdAt", "<", dateToDatabaseTimestamp(period.end)),
	]);
}
