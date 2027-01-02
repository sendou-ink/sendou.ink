import { sql } from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { TablesInsertable } from "~/db/tables";
import * as PlusSuggestionRepository from "~/features/plus-suggestions/PlusSuggestionRepository.server";
import {
	nextNonCompletedVoting,
	votingMonthColumns,
	votingMonthOf,
} from "~/features/plus-voting/core";
import { invariant } from "~/utils/invariant";
import { type CommonUser, commonUserSelect } from "~/utils/kysely.server";
import type { Unwrapped } from "~/utils/types";
import * as PlusVoting from "./core/PlusVoting";

export async function findAllPlusTiersFromLatestVoting() {
	// resolving month & year first lets SQLite push the filter into the PlusVotingResult view
	const latestVoting = await db
		.selectFrom("PlusVote")
		.select(["PlusVote.year", "PlusVote.month"])
		.where("PlusVote.becomesValidAt", "<", Temporal.Now.instant())
		.orderBy("PlusVote.year", "desc")
		.orderBy("PlusVote.month", "desc")
		.limit(1)
		.executeTakeFirst();

	const rows = latestVoting
		? await db
				.selectFrom("PlusVotingResult")
				.select([
					"PlusVotingResult.votedId",
					"PlusVotingResult.tier",
					"PlusVotingResult.score",
					"PlusVotingResult.wasSuggested",
				])
				.where("PlusVotingResult.year", "=", latestVoting.year)
				.where("PlusVotingResult.month", "=", latestVoting.month)
				.execute()
		: [];

	const withPassed = PlusVoting.computePassedVoting(rows);
	return PlusVoting.computeFreshPlusTiers(withPassed);
}

export type ResultsByMonthItem = Unwrapped<typeof findResultsByMonth>;
export async function findResultsByMonth(votingMonth: Temporal.PlainYearMonth) {
	const { month, year } = votingMonthColumns(votingMonth);

	const rows = await db
		.selectFrom("PlusVotingResult")
		.innerJoin("User", "PlusVotingResult.votedId", "User.id")
		.select((eb) => [
			...commonUserSelect(eb),
			"PlusVotingResult.wasSuggested",
			"PlusVotingResult.tier",
			"PlusVotingResult.score",
			"PlusVotingResult.votedId",
		])
		.where("PlusVotingResult.month", "=", month)
		.where("PlusVotingResult.year", "=", year)
		.orderBy(sql`"User"."username" collate nocase`, "asc")
		.execute();

	return Object.values(
		R.groupBy(PlusVoting.computePassedVoting(rows), (row) => row.tier),
	)
		.map((tierRows) => {
			const [passed, failed] = R.partition(tierRows, (row) => row.passedVoting);

			return { tier: tierRows[0].tier, passed, failed };
		})
		.sort((a, b) => a.tier - b.tier);
}

type Bio = { text: string; markdown: boolean };

export type UsersForVoting = {
	user: Pick<CommonUser, "id" | "username" | "avatar"> & {
		bio: Bio | null;
	};
	suggestion?: PlusSuggestionRepository.FindAllByMonthItem;
}[];

export async function findAllUsersForVoting(loggedInUser: {
	id: number;
	plusTier: number;
}) {
	const members = await db
		.selectFrom("User")
		.innerJoin("PlusTier", "PlusTier.userId", "User.id")
		.select((eb) => commonUserSelect(eb))
		.where("PlusTier.tier", "=", loggedInUser.plusTier)
		.execute();

	const votingRange = nextNonCompletedVoting();
	invariant(votingRange, "No next voting found");

	const suggestedUsers = await PlusSuggestionRepository.findAllByMonth({
		votingMonth: votingMonthOf(votingRange),
		tier: loggedInUser.plusTier,
	});

	// bios are not part of a suggestion (the suggestions page does not render them)
	const bios = await findBiosByUserIds([
		...members.map((member) => member.id),
		...suggestedUsers.map((suggestion) => suggestion.suggested.id),
	]);

	const withBio = ({ id, username, avatar }: CommonUser) => ({
		id,
		username,
		avatar,
		bio: bios.get(id) ?? null,
	});

	const result: UsersForVoting = [
		...members.map((member) => ({ user: withBio(member) })),
		...suggestedUsers.map((suggestion) => ({
			user: withBio(suggestion.suggested),
			suggestion,
		})),
	];

	return R.shuffle(result.filter(({ user }) => user.id !== loggedInUser.id));
}

export async function hasVoted({
	authorId,
	votingMonth,
}: {
	authorId: number;
	votingMonth: Temporal.PlainYearMonth;
}) {
	const { month, year } = votingMonthColumns(votingMonth);

	const rows = await db
		.selectFrom("PlusVote")
		.select(({ eb }) => eb.lit(1).as("one"))
		.where("PlusVote.authorId", "=", authorId)
		.where("PlusVote.month", "=", month)
		.where("PlusVote.year", "=", year)
		.execute();

	return rows.length > 0;
}

export type UpsertManyPlusVotesArgs = Array<
	Pick<
		TablesInsertable["PlusVote"],
		"tier" | "authorId" | "votedId" | "score" | "becomesValidAt"
	> & { votingMonth: Temporal.PlainYearMonth }
>;
export function upsertMany(votes: UpsertManyPlusVotesArgs) {
	const firstVote = votes[0];
	const { month, year } = votingMonthColumns(firstVote.votingMonth);

	return db.transaction().execute(async (trx) => {
		await trx
			.deleteFrom("PlusVote")
			.where("PlusVote.authorId", "=", firstVote.authorId)
			.where("PlusVote.month", "=", month)
			.where("PlusVote.year", "=", year)
			.execute();

		await trx
			.insertInto("PlusVote")
			.values(
				votes.map(({ votingMonth, ...vote }) => ({
					...vote,
					...votingMonthColumns(votingMonth),
				})),
			)
			.execute();
	});
}

/** Bios as the profile page's bio widget stores them, keyed by user id. */
async function findBiosByUserIds(userIds: number[]) {
	const rows = await db
		.selectFrom("UserWidget")
		.select([
			"UserWidget.userId",
			// cast keeps a bio that happens to look like JSON a string, the dialect
			// parses raw selections starting with `json` as documents
			sql<
				string | null
			>`cast(json_extract("UserWidget"."widget", '$.settings.bio') as text)`.as(
				"bio",
			),
			sql<string>`json_extract("UserWidget"."widget", '$.id')`.as("widgetId"),
		])
		.where("UserWidget.userId", "in", userIds)
		.where(sql`json_extract("UserWidget"."widget", '$.id')`, "in", [
			"bio",
			"bio-md",
		])
		.orderBy("UserWidget.index", "asc")
		.execute();

	const bios = new Map<number, Bio>();
	for (const row of rows) {
		// a user can have both bio widgets, the one higher up their profile wins
		if (row.bio && !bios.has(row.userId)) {
			bios.set(row.userId, {
				text: row.bio,
				markdown: row.widgetId === "bio-md",
			});
		}
	}

	return bios;
}
