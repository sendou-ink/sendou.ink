import type { Transaction } from "kysely";
import { ordinal } from "openskill";
import { db } from "~/db/sql";
import type { DB, Tables } from "~/db/tables";
import { databaseTimestampNow } from "~/utils/dates";

type InsertMatchSkills = Pick<
	Tables["Skill"],
	"groupMatchId" | "identifier" | "mu" | "season" | "sigma" | "userId"
>[];

/** Inserts the new skill rows resulting from a match. */
export async function insertMatchSkills(
	skills: InsertMatchSkills,
	trx?: Transaction<DB>,
): Promise<void> {
	if (!trx) {
		return db
			.transaction()
			.execute((newTrx) => insertMatchSkills(skills, newTrx));
	}

	const createdAt = databaseTimestampNow();

	for (const skill of skills) {
		await trx
			.insertInto("Skill")
			.values({
				...skill,
				createdAt,
				ordinal: ordinal(skill),
				matchesCount: (await findPreviousMatchesCount(skill, trx)) + 1,
			})
			.execute();
	}
}

async function findPreviousMatchesCount(
	{ userId, identifier, season }: InsertMatchSkills[number],
	trx: Transaction<DB>,
) {
	const previousSkill = await trx
		.selectFrom("Skill")
		.select(({ fn }) => fn.max("matchesCount").as("maxMatchesCount"))
		.where((eb) =>
			userId === null
				? eb("identifier", "=", identifier)
				: eb("userId", "=", userId),
		)
		.where("season", "=", season)
		.executeTakeFirst();

	return previousSkill?.maxMatchesCount ?? 0;
}
