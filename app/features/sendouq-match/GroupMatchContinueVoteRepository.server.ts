import type { Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB, TablesInsertable } from "~/db/tables";
import { actorId } from "~/features/auth/core/user.server";
import { toDBBoolean } from "~/utils/sql";

/** Every continue vote cast in the given groups. */
export async function findAllByGroupIds(
	groupIds: number[],
	trx?: Transaction<DB>,
) {
	const rows = await (trx ?? db)
		.selectFrom("GroupMatchContinueVote")
		.select([
			"GroupMatchContinueVote.groupId",
			"GroupMatchContinueVote.userId",
			"GroupMatchContinueVote.isContinuing",
			"GroupMatchContinueVote.votedAt",
		])
		.where("GroupMatchContinueVote.groupId", "in", groupIds)
		.execute();

	return rows.map((row) => ({
		...row,
		isContinuing: Boolean(row.isContinuing),
	}));
}

/** Records the user's continue vote. A no vote also clears the group's yes votes, cast for a size that no longer applies. */
export async function castOwnVote(
	{ groupId, isContinuing }: { groupId: number; isContinuing: boolean },
	trx?: Transaction<DB>,
): Promise<void> {
	if (!trx) {
		return db
			.transaction()
			.execute((newTrx) => castOwnVote({ groupId, isContinuing }, newTrx));
	}

	if (!isContinuing) {
		// a yes vote is for a specific size: wanting to keep a full group is not
		// wanting to continue with 3, so everyone revotes
		await trx
			.deleteFrom("GroupMatchContinueVote")
			.where("GroupMatchContinueVote.groupId", "=", groupId)
			.where("GroupMatchContinueVote.isContinuing", "=", 1)
			.execute();
	}

	await upsertAll(
		{ voters: [{ groupId, userId: actorId() }], isContinuing },
		trx,
	);
}

/** Records the same continue vote for each voter, replacing the one they had cast. */
export async function upsertAll(
	{
		voters,
		isContinuing,
	}: {
		voters: Array<
			Pick<TablesInsertable["GroupMatchContinueVote"], "groupId" | "userId">
		>;
		isContinuing: boolean;
	},
	trx: Transaction<DB>,
) {
	const vote = { isContinuing: toDBBoolean(isContinuing) };

	await trx
		.insertInto("GroupMatchContinueVote")
		.values(voters.map((voter) => ({ ...voter, ...vote })))
		.onConflict((oc) => oc.columns(["groupId", "userId"]).doUpdateSet(vote))
		.execute();
}
