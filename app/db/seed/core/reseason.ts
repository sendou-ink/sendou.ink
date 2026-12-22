import { db } from "~/db/sql";

/**
 * Moves every season stamped row (skills, which the season stats go by too) to `season`. Concluding stamps the current
 * season, so backdated matches still leave their results in the ongoing one.
 */
export async function reseason(season: number) {
	// biome-ignore lint/plugin: moves every row by design
	await db.updateTable("Skill").set({ season }).execute();
}
