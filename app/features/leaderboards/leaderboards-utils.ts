import * as Seasons from "~/features/mmr/core/Seasons";

/** The season the leaderboards page shows for the picked one: the current or last one when none or an unknown one is picked. */
export function shownSeason(pickedSeason: number | null) {
	return (
		Seasons.allStarted().find((nth) => nth === pickedSeason) ??
		Seasons.currentOrPrevious()!.nth
	);
}
