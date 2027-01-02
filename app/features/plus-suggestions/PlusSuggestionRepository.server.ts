import type {
	ExpressionBuilder,
	Insertable,
	NotNull,
	Transaction,
} from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { DB } from "~/db/tables";
import {
	isVotingActive,
	votingMonthColumns,
} from "~/features/plus-voting/core";
import { formatDistanceToNow } from "~/utils/dates";
import { commonUserSelect, jsonObjectFrom } from "~/utils/kysely.server";
import type { Unwrapped } from "~/utils/types";
import {
	isPlusTier,
	type PlusTier,
	ZERO_SUGGESTION_COUNTS,
} from "./plus-suggestions-constants";

export type FindAllByMonthItem = Unwrapped<typeof findAllByMonth>;

export async function findAllByMonth({
	votingMonth,
	tier,
}: {
	votingMonth: Temporal.PlainYearMonth;
	tier?: number;
}) {
	const { month, year } = votingMonthColumns(votingMonth);

	let query = db
		.selectFrom("PlusSuggestion")
		.select(({ eb }) => [
			"PlusSuggestion.id",
			"PlusSuggestion.createdAt",
			"PlusSuggestion.updatedAt",
			"PlusSuggestion.text",
			"PlusSuggestion.tier",
			suggestedPlusTier(eb),
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select(["User.id", "User.username"])
					.whereRef("PlusSuggestion.authorId", "=", "User.id"),
			).as("author"),
			jsonObjectFrom(
				eb
					.selectFrom("User")
					.select((userEb) => commonUserSelect(userEb))
					.whereRef("PlusSuggestion.suggestedId", "=", "User.id"),
			).as("suggested"),
		])
		.where("PlusSuggestion.month", "=", month)
		.where("PlusSuggestion.year", "=", year);

	if (typeof tier === "number") {
		query = query.where("PlusSuggestion.tier", "=", tier);
	}

	const allRows = await query
		.orderBy("PlusSuggestion.createdAt", "asc")
		.orderBy("PlusSuggestion.id", "asc")
		.$narrowType<{ author: NotNull; suggested: NotNull }>()
		.execute();

	// drops suggestions made between voting ending and people gaining access from the leaderboard
	const rows = allRows.filter(
		(r) => !r.suggestedPlusTier || r.suggestedPlusTier > r.tier,
	);

	const votingActive =
		process.env.NODE_ENV === "test" ? false : isVotingActive();

	return Object.values(
		R.groupBy(rows, (row) => `${row.tier}-${row.suggested.id}`),
	)
		.map((suggestionRows) => ({
			tier: suggestionRows[0].tier,
			suggested: suggestionRows[0].suggested,
			entries: suggestionRows.map((row, index) => ({
				id: row.id,
				text: row.text,
				createdAtRelative: relativeTime(row.createdAt),
				createdAt: row.createdAt,
				updatedAt: row.updatedAt,
				updatedAtRelative: row.updatedAt ? relativeTime(row.updatedAt) : null,
				author: row.author,
				permissions: entryPermissions({
					authorId: row.author.id,
					isFirstSuggestion: index === 0,
					entryCount: suggestionRows.length,
					votingActive,
				}),
			})),
		}))
		.sort((a, b) =>
			Temporal.Instant.compare(b.entries[0].createdAt, a.entries[0].createdAt),
		);
}

export interface MonthSummary {
	/** How many users have been suggested, per tier. */
	suggestionCountsByTier: Record<PlusTier, number>;
	/** Tiers `userId` has themselves been suggested to. */
	suggestedForTiers: Array<PlusTier>;
	/** Whether `userId` has started a suggestion of their own this month. */
	hasSuggested: boolean;
}

export async function findMonthSummary({
	votingMonth,
	userId,
}: {
	votingMonth: Temporal.PlainYearMonth;
	userId: number | null;
}): Promise<MonthSummary> {
	const { month, year } = votingMonthColumns(votingMonth);

	const rows = await db
		.selectFrom("PlusSuggestion")
		.select(({ eb }) => [
			"PlusSuggestion.tier",
			"PlusSuggestion.suggestedId",
			"PlusSuggestion.authorId",
			suggestedPlusTier(eb),
		])
		.where("PlusSuggestion.month", "=", month)
		.where("PlusSuggestion.year", "=", year)
		.orderBy("PlusSuggestion.createdAt", "asc")
		.orderBy("PlusSuggestion.id", "asc")
		.execute();

	const suggestionCountsByTier = { ...ZERO_SUGGESTION_COUNTS };
	const suggestedForTiers: Array<PlusTier> = [];
	const seenSuggestions = new Set<string>();
	let hasSuggested = false;

	for (const row of rows) {
		if (row.suggestedPlusTier && row.suggestedPlusTier <= row.tier) continue;
		if (!isPlusTier(row.tier)) continue;

		// rows are in creation order: the first row of a suggestion started it, later ones are comments
		const key = `${row.tier}-${row.suggestedId}`;
		if (seenSuggestions.has(key)) continue;
		seenSuggestions.add(key);

		suggestionCountsByTier[row.tier]++;
		if (row.suggestedId === userId) suggestedForTiers.push(row.tier);
		if (row.authorId === userId) hasSuggested = true;
	}

	return { suggestionCountsByTier, suggestedForTiers, hasSuggested };
}

export function insert({
	votingMonth,
	...args
}: Omit<Insertable<DB["PlusSuggestion"]>, "month" | "year"> & {
	votingMonth: Temporal.PlainYearMonth;
}) {
	return db
		.insertInto("PlusSuggestion")
		.values({ ...args, ...votingMonthColumns(votingMonth) })
		.returning("id")
		.executeTakeFirstOrThrow();
}

export function updateTextById(id: number, text: string) {
	return db
		.updateTable("PlusSuggestion")
		.set({ text, updatedAt: Temporal.Now.instant() })
		.where("id", "=", id)
		.execute();
}

export function deleteById(id: number) {
	return db.deleteFrom("PlusSuggestion").where("id", "=", id).execute();
}

export function deleteWithCommentsBySuggestedUserId({
	tier,
	userId,
	votingMonth,
}: {
	tier: number;
	userId: number;
	votingMonth: Temporal.PlainYearMonth;
}) {
	const { month, year } = votingMonthColumns(votingMonth);

	return db
		.deleteFrom("PlusSuggestion")
		.where("PlusSuggestion.suggestedId", "=", userId)
		.where("PlusSuggestion.tier", "=", tier)
		.where("PlusSuggestion.month", "=", month)
		.where("PlusSuggestion.year", "=", year)
		.execute();
}

/**
 * Deletes the suggestions of votings no votes have been cast in yet whose suggested user is now in the tier or above,
 * e.g. someone suggested after the previous voting ended who then got the tier from the leaderboard.
 * Left in place, the voting results would count them as suggested instead of as members.
 */
export function deleteAllOfMembersBeforeVoting(trx?: Transaction<DB>) {
	return (trx ?? db)
		.deleteFrom("PlusSuggestion")
		.where(({ exists, selectFrom }) =>
			exists(
				selectFrom("PlusTier")
					.select("PlusTier.userId")
					.whereRef("PlusTier.userId", "=", "PlusSuggestion.suggestedId")
					.whereRef("PlusTier.tier", "<=", "PlusSuggestion.tier"),
			),
		)
		.where(({ not, exists, selectFrom }) =>
			not(
				exists(
					selectFrom("PlusVote")
						.select("PlusVote.month")
						.whereRef("PlusVote.year", "=", "PlusSuggestion.year")
						.whereRef("PlusVote.month", "=", "PlusSuggestion.month"),
				),
			),
		)
		.execute();
}

// the plus pages' own texts are in English only
function relativeTime(time: Temporal.Instant) {
	return formatDistanceToNow(time, { language: "en", addSuffix: true });
}

// the first entry is the suggestion itself; deleting it deletes the whole
// suggestion which the author may only do while it has no comments
function entryPermissions({
	authorId,
	isFirstSuggestion,
	entryCount,
	votingActive,
}: {
	authorId: number;
	isFirstSuggestion: boolean;
	entryCount: number;
	votingActive: boolean;
}) {
	if (!isFirstSuggestion) {
		return { EDIT: [], DELETE: [authorId] };
	}

	if (votingActive) {
		return { EDIT: [], DELETE: [] };
	}

	return {
		EDIT: [authorId],
		DELETE: entryCount === 1 ? [authorId] : [],
	};
}

/** Plus tier the suggested user already has, if any. */
function suggestedPlusTier(eb: ExpressionBuilder<DB, "PlusSuggestion">) {
	return eb
		.selectFrom("PlusTier")
		.select("PlusTier.tier")
		.whereRef("PlusTier.userId", "=", "PlusSuggestion.suggestedId")
		.as("suggestedPlusTier");
}
