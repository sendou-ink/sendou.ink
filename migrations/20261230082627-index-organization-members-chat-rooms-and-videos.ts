import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await sql`create index "tournament_organization_member_user_id" on "TournamentOrganizationMember" ("userId")`.execute(
			trx,
		);
		await sql`create index "chat_room_type_expires_at" on "ChatRoom" ("type", "expiresAt") where "closedAt" is null`.execute(
			trx,
		);
		await sql`create index "video_youtube_published_at" on "Video" ("youtubePublishedAt")`.execute(
			trx,
		);
		// the chat room index above with the type first covers finding the expired rooms too, there are only a few types to skip through
		await sql`drop index "chat_room_expires_at"`.execute(trx);
	});
}
