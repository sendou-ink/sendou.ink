import { db } from "~/db/sql";
import * as HelpdeskRepository from "~/features/helpdesk/HelpdeskRepository.server";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";

const discordId = process.argv[2]?.trim();

invariant(discordId, "discord id is required (argument 1)");

const user = await db
	.selectFrom("User")
	.select("id")
	.where("discordId", "=", discordId)
	.executeTakeFirst();

invariant(user, `user with discord id ${discordId} not found`);

const userId = user.id;

const unlinkedHelpdeskPostIds = await db.transaction().execute(async (trx) => {
	const postIds = await HelpdeskRepository.unlinkUser(userId, trx);

	await trx.deleteFrom("Build").where("ownerId", "=", userId).execute();
	await trx.deleteFrom("User").where("id", "=", userId).execute();

	return postIds;
});

if (unlinkedHelpdeskPostIds.length > 0) {
	logger.info(
		`Turned helpdesk posts about the user into "Something else" posts: ${unlinkedHelpdeskPostIds.join(", ")}`,
	);
}
logger.info(`Deleted user with discord id: ${discordId}`);
