import * as Seasons from "~/features/mmr/core/Seasons";

export function shownSeason(pickedSeason: number | null) {
	return (
		Seasons.allStarted().find((nth) => nth === pickedSeason) ??
		Seasons.currentOrPrevious()!.nth
	);
}
