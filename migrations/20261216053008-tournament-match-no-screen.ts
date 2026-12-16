import { type Kysely, sql } from "kysely";

/** Saves whether Splattercolor Screen is banned in a tournament match when it starts. Matches that already started or have a winner are filled in from their players' current settings. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.alterTable("TournamentMatch")
			.addColumn("noScreen", "integer")
			.execute();

		await sql`
			update "TournamentMatch"
			set "noScreen" = exists (
				select 1
				from "TournamentTeamMember"
				inner join "User" on "User"."id" = "TournamentTeamMember"."userId"
				where "TournamentTeamMember"."tournamentTeamId" in (
					"TournamentMatch"."opponentOne" ->> '$.id',
					"TournamentMatch"."opponentTwo" ->> '$.id'
				)
				and ("User"."noScreen" = 1 or "User"."noScreenNew" = 1)
			)
			where "opponentOne" ->> '$.id' is not null
				and "opponentTwo" ->> '$.id' is not null
				and ("startedAt" is not null or "winnerSide" is not null)
		`.execute(trx);
	});
}
