import { sub } from "date-fns";
import type { Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB, Tables, TablesInsertable } from "~/db/tables";
import type { TournamentAuditLogMetadata } from "~/db/tables-json";
import { actorId } from "~/features/auth/core/user.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { commonUserSelect, jsonObjectFrom } from "~/utils/kysely.server";

export const AUDIT_LOG_PAGE_SIZE = 30;

type TournamentAuditLogType = Tables["TournamentAuditLog"]["type"];

interface InsertArgs {
	type: TournamentAuditLogType;
	/** The team the event concerns. Its identity is preserved in `TournamentTeamHistory`. */
	tournamentTeamId: number;
	/** The affected member, for member-level events. */
	subjectUserId?: number | null;
	metadata?: TournamentAuditLogMetadata | null;
}

interface LogFilters {
	tournamentId: number;
	type?: TournamentAuditLogType;
	tournamentTeamHistoryId?: number;
}

/**
 * Inserts an audit log event in the caller's transaction, actor from `actorId()`. Ensures a
 * `TournamentTeamHistory` row exists so the event stays readable after the team is hard-deleted.
 */
export async function insert(args: InsertArgs, trx: Transaction<DB>) {
	const team = await trx
		.selectFrom("TournamentTeam")
		.select([
			"TournamentTeam.tournamentId",
			"TournamentTeam.name",
			"TournamentTeam.tournamentTeamHistoryId",
		])
		.where("TournamentTeam.id", "=", args.tournamentTeamId)
		.executeTakeFirstOrThrow();

	const tournamentTeamHistoryId =
		team.tournamentTeamHistoryId ??
		(await insertTeamHistory(
			{
				tournamentTeamId: args.tournamentTeamId,
				tournamentId: team.tournamentId,
				name: team.name,
			},
			trx,
		));

	await trx
		.insertInto("TournamentAuditLog")
		.values({
			tournamentId: team.tournamentId,
			type: args.type,
			actorUserId: actorId(),
			subjectUserId: args.subjectUserId ?? null,
			tournamentTeamHistoryId,
			metadata: args.metadata ? JSON.stringify(args.metadata) : null,
		})
		.execute();
}

/** Inserts an audit log event concerning no team (e.g. a match) in the caller's transaction, actor from `actorId()`. */
export async function insertTournamentEvent(
	args: {
		tournamentId: number;
		type: TournamentAuditLogType;
		metadata: TournamentAuditLogMetadata;
	},
	trx: Transaction<DB>,
) {
	await trx
		.insertInto("TournamentAuditLog")
		.values({
			tournamentId: args.tournamentId,
			type: args.type,
			actorUserId: actorId(),
			subjectUserId: null,
			tournamentTeamHistoryId: null,
			metadata: JSON.stringify(args.metadata),
		})
		.execute();
}

/**
 * Fresh history row linked from the team, so a `TournamentTeam.id` SQLite reuses after a
 * hard-deletion never inherits the deleted team's identity. Returns the history id.
 */
async function insertTeamHistory(
	args: TablesInsertable["TournamentTeamHistory"],
	trx: Transaction<DB>,
) {
	const { id } = await trx
		.insertInto("TournamentTeamHistory")
		.values(args)
		.returning("id")
		.executeTakeFirstOrThrow();

	await trx
		.updateTable("TournamentTeam")
		.set({ tournamentTeamHistoryId: id })
		.where("TournamentTeam.id", "=", args.tournamentTeamId)
		.execute();

	return id;
}

/** Keeps the preserved name current after a rename. No-op without a history row (created on the first audited event). */
export function updateTeamHistoryName(
	trx: Transaction<DB>,
	{ tournamentTeamId, name }: { tournamentTeamId: number; name: string },
) {
	return trx
		.updateTable("TournamentTeamHistory")
		.set({ name })
		.where("TournamentTeamHistory.id", "=", (eb) =>
			eb
				.selectFrom("TournamentTeam")
				.select("TournamentTeam.tournamentTeamHistoryId")
				.where("TournamentTeam.id", "=", tournamentTeamId),
		)
		.execute();
}

/** A page of events, newest first, optionally filtered by type and/or team, with actor, affected member and (preserved) team name. */
export function findByTournamentId({
	limit,
	offset,
	...filters
}: LogFilters & { limit: number; offset: number }) {
	return filteredLogsQuery(filters)
		.select((eb) => [
			"TournamentAuditLog.id",
			"TournamentAuditLog.type",
			"TournamentAuditLog.createdAt",
			"TournamentAuditLog.metadata",
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("User.id", "=", "TournamentAuditLog.actorUserId"),
			).as("actor"),
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("User.id", "=", "TournamentAuditLog.subjectUserId"),
			).as("subject"),
			jsonObjectFrom(
				eb
					.selectFrom("TournamentTeamHistory")
					.select([
						"TournamentTeamHistory.id",
						"TournamentTeamHistory.tournamentTeamId",
						"TournamentTeamHistory.name",
					])
					.whereRef(
						"TournamentTeamHistory.id",
						"=",
						"TournamentAuditLog.tournamentTeamHistoryId",
					),
			).as("team"),
		])
		.orderBy("TournamentAuditLog.createdAt", "desc")
		.orderBy("TournamentAuditLog.id", "desc")
		.limit(limit)
		.offset(offset)
		.execute();
}

/** Event count under the same filters as {@link findByTournamentId}, for pagination. */
export async function countByTournamentId(filters: LogFilters) {
	const result = await filteredLogsQuery(filters)
		.select((eb) => eb.fn.countAll<number>().as("count"))
		.executeTakeFirstOrThrow();

	return result.count;
}

/** Deletes audit log events older than three months. */
export function deleteOld() {
	return db
		.deleteFrom("TournamentAuditLog")
		.where(
			"createdAt",
			"<",
			dateToDatabaseTimestamp(sub(new Date(), { months: 3 })),
		)
		.executeTakeFirst();
}

/** Every team (deleted ones included) in the tournament's audit log, for the team filter. */
export function findTeamsByTournamentId(tournamentId: number) {
	return db
		.selectFrom("TournamentTeamHistory")
		.select([
			"TournamentTeamHistory.id",
			"TournamentTeamHistory.tournamentTeamId",
			"TournamentTeamHistory.name",
		])
		.where("TournamentTeamHistory.tournamentId", "=", tournamentId)
		.orderBy("TournamentTeamHistory.name", "asc")
		.execute();
}

function filteredLogsQuery({
	tournamentId,
	type,
	tournamentTeamHistoryId,
}: LogFilters) {
	let query = db
		.selectFrom("TournamentAuditLog")
		.where("TournamentAuditLog.tournamentId", "=", tournamentId);

	if (type) {
		query = query.where("TournamentAuditLog.type", "=", type);
	}
	if (typeof tournamentTeamHistoryId === "number") {
		query = query.where(
			"TournamentAuditLog.tournamentTeamHistoryId",
			"=",
			tournamentTeamHistoryId,
		);
	}

	return query;
}
