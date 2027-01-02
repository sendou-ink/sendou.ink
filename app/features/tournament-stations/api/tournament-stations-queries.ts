import { query } from "@solidjs/router";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import { notFound } from "~/utils/http-errors.server";
import * as StationsBoard from "../core/StationsBoard";
import * as StationsDisplay from "../core/StationsDisplay";
import { tournamentStationsState } from "../core/tournamentStationsState.server";
import { stationsBoardTopics } from "../tournament-stations-utils";

export type TournamentStationsDisplayData = Awaited<
	ReturnType<typeof tournamentStationsDisplay>
>;

/**
 * What the venue's screens of a LAN tournament show on `/to/:id/stations/display`, open to anyone: each station with the
 * match it plays and the ones up next, the matches waiting for one. A finalized tournament's are empty.
 */
export const tournamentStationsDisplay = query(async (tournamentId: string) => {
	"use server";

	const { tournament } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "view" },
	);
	if (!tournament.isLan) notFound();

	const state = await tournamentStationsState(tournament);
	const display = tournament.ctx.isFinalized
		? { stations: [], waiting: [] }
		: StationsDisplay.build({
				tournament,
				board: StationsBoard.build({
					tournament,
					stations: state?.stations ?? [],
					placements: state?.placements ?? [],
					matchStarts: new Map(),
					now: Temporal.Now.instant().epochMilliseconds,
				}),
				matchStarts: state?.etas.matchStarts ?? new Map(),
			});

	return {
		tournamentId: tournament.ctx.id,
		loadedAt: Temporal.Now.instant().epochMilliseconds,
		tournamentName: tournament.ctx.name,
		logoUrl: tournament.ctx.logoUrl,
		isFinalized: Boolean(tournament.ctx.isFinalized),
		hasStarted: tournament.hasStarted,
		...display,
		// the stream listens to these, a bracket starting adds its own
		topicsKey: tournament.ctx.isFinalized
			? null
			: stationsBoardTopics(tournament).join(","),
	};
}, "tournamentStationsDisplay");
