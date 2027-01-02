import { nanoid } from "nanoid";
import { db } from "~/db/sql";

const LOG_IN_LINK_LENGTH = 12;
const LOG_IN_LINK_VALID_FOR_MINUTES = 10;

export function insert(userId: number) {
	return db
		.insertInto("LogInLink")
		.values({
			code: nanoid(LOG_IN_LINK_LENGTH),
			expiresAt: Temporal.Now.instant().add({
				minutes: LOG_IN_LINK_VALID_FOR_MINUTES,
			}),
			userId,
		})
		.returningAll()
		.executeTakeFirstOrThrow();
}

export function deleteByCode(code: string) {
	return db.deleteFrom("LogInLink").where("code", "=", code).execute();
}

export function findValidByCode(code: string) {
	return db
		.selectFrom("LogInLink")
		.select("userId")
		.where("code", "=", code)
		.where("expiresAt", ">", Temporal.Now.instant())
		.executeTakeFirst();
}
