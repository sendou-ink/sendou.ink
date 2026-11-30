import { type Kysely, sql } from "kysely";

/**
 * Pickup team logos are auto-validated, but some were saved unvalidated and,
 * as the moderation queue doesn't list tournament teams, could never show up.
 * Images also used where moderators do review them are left to the queue.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await sql`
		update "UnvalidatedUserSubmittedImage"
		set "validatedAt" = unixepoch()
		where "validatedAt" is null
			and "id" in (select "avatarImgId" from "TournamentTeam")
			and "id" not in (select "avatarImgId" from "Team" where "avatarImgId" is not null)
			and "id" not in (select "bannerImgId" from "Team" where "bannerImgId" is not null)
			and "id" not in (select "imgId" from "Art" where "imgId" is not null)
			and "id" not in (select "avatarImgId" from "CalendarEvent" where "avatarImgId" is not null)
	`.execute(db);
}
