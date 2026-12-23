import { type Kysely, sql } from "kysely";

const UNUSED_KEYS = [
	"teamsPerGroup",
	"thirdPlaceMatch",
	"swiss",
	"enableNoScreenToggle",
	"deadlines",
	"requireSendouQParticipation",
	"autoCheckInAll",
];

/**
 * Old tournaments have their group sizes and Swiss rounds saved for the whole tournament instead of
 * for the bracket they are about. They move to the brackets that don't have their own, and the
 * settings nothing reads anymore go.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		const { rows: tournaments } = await sql<{ id: number; settings: string }>`
			select "id", "settings" from "Tournament"
		`.execute(trx);

		for (const tournament of tournaments) {
			const settings = JSON.parse(tournament.settings);
			if (!UNUSED_KEYS.some((key) => key in settings)) continue;

			for (const bracket of settings.bracketProgression) {
				if (bracket.type === "round_robin" && settings.teamsPerGroup) {
					bracket.settings = {
						teamsPerGroup: settings.teamsPerGroup,
						...bracket.settings,
					};
				}
				if (bracket.type === "swiss" && settings.swiss) {
					bracket.settings = {
						groupCount: settings.swiss.groupCount,
						roundCount: settings.swiss.roundCount,
						...bracket.settings,
					};
				}
			}
			for (const key of UNUSED_KEYS) {
				delete settings[key];
			}

			await sql`
				update "Tournament"
				set "settings" = ${JSON.stringify(settings)}
				where "id" = ${tournament.id}
			`.execute(trx);
		}
	});
}
