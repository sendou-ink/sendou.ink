import type { Kysely } from "kysely";

const EMPTY_CHARACTER_REGEX =
	/[\p{Default_Ignorable_Code_Point}\u2800\uFFF9-\uFFFB\p{Cc}]/gu;

/**
 * Custom names were saved that show as nothing (e.g. a lone Arabic letter mark), as the
 * text field only removed a hand-picked list of invisible characters. Clearing them makes
 * those users show up under their Discord name again.
 */
export async function up(db: Kysely<any>): Promise<void> {
	const users: Array<{ id: number; customName: string }> = await db
		.selectFrom("User")
		.select(["id", "customName"])
		.where("customName", "is not", null)
		.execute();

	const blankNameUserIds = users
		.filter(
			(user) =>
				user.customName.replace(EMPTY_CHARACTER_REGEX, "").trim() === "",
		)
		.map((user) => user.id);

	if (blankNameUserIds.length === 0) return;

	await db
		.updateTable("User")
		.set({ customName: null })
		.where("id", "in", blankNameUserIds)
		.execute();
}
