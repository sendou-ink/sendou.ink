import type { Params } from "react-router";
import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import {
	clearTournamentDataCache,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { notifyStationsChanged } from "~/features/tournament-stations/core/notifyStationsChanged.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { stationsFormSchemaServer } from "~/features/tournament-stations/tournament-stations-schemas.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import { defineAction } from "~/form/define-action.server";
import { errorToastIfFalsy } from "~/utils/remix.server";

export const action = defineAction(
	{ body: stationsBodySchema },
	async ({ params, body }) => {
		const { tournament, tournamentId } = await tournamentFromParams(params, {
			for: "organizer",
		});
		errorToastIfFalsy(
			tournament.isLan && !tournament.ctx.isFinalized,
			"Stations can't be edited",
		);

		const currentStations =
			await TournamentStationRepository.findAllByTournamentId(tournamentId);
		const currentStationIds = currentStations.map((station) => station.id);
		errorToastIfFalsy(
			currentStationIds.length === body.loadedStationIds.length &&
				currentStationIds.every((id) => body.loadedStationIds.includes(id)),
			"The stations were changed by someone else in the meantime. Reload the page and try again.",
		);

		const placementsBefore =
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			);
		const stations = body.stations.map((station) => {
			const castAccount = (tournament.ctx.castAccounts ?? []).find(
				(account) => LiveStream.key(account) === station.castAccount,
			);

			return {
				id: station.stationId ?? null,
				name: station.name,
				locationNote: station.locationNote,
				castAccount: castAccount
					? { platform: castAccount.platform, account: castAccount.account }
					: null,
			};
		});
		for (const current of currentStations) {
			if (!current.castAccount) continue;

			const linkedTo = stations.find(
				(station) => station.id === current.id,
			)?.castAccount;
			errorToastIfFalsy(
				(linkedTo && LiveStream.isSameAccount(linkedTo, current.castAccount)) ||
					!StreamQueue.stationEntry(
						StreamQueue.ofChannel(
							tournament.ctx.streamQueue,
							current.castAccount,
						),
					),
				`${current.name} is playing a match of its stream queue: wait for it to end or move it off the station on the stations board`,
			);
		}

		await TournamentStationRepository.setStations({
			tournamentId,
			autoAssign: body.autoAssign,
			stations,
			// a station becoming a stream station keeps its matches, now in front of its channel's queue
			queuedFromStations: stations.flatMap(({ id, castAccount }) => {
				if (id === null || !castAccount) return [];

				return placementsBefore.flatMap(({ stationId, matchId }) =>
					stationId === id &&
					tournament.matchIdToBracketIdx(matchId) !== null &&
					tournament.matchStatusById(matchId) !== "COMPLETED" &&
					!tournament.streamQueueEntryByMatchId(matchId)
						? [
								{
									channel: castAccount,
									matchId,
									pair: StreamQueueBoard.pairOfMatch(tournament, matchId),
								},
							]
						: [],
				);
			}),
		});

		clearTournamentDataCache(tournamentId);
		BroadcastHub.refreshTournament(tournamentId);
		notifyStationsChanged({
			tournament,
			matchIds: placementsBefore.map((placement) => placement.matchId),
		});
		await autoAssignStations(tournament);

		return null;
	},
);

async function stationsBodySchema({ params }: { params: Params<string> }) {
	const { tournament } = await tournamentFromParams(params, {
		for: "organizer",
	});

	return stationsFormSchemaServer({ tournament });
}
