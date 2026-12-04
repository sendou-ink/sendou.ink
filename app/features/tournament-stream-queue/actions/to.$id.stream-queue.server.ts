import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	notifyTournamentStatusChanged,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentChannel } from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentMatchChannel } from "~/features/tournament-match/tournament-match-utils";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { notifyStationsChanged } from "~/features/tournament-stations/core/notifyStationsChanged.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { defineAction } from "~/form/define-action.server";
import { errorToastIfFalsy } from "~/utils/remix.server";
import { assertUnreachable } from "~/utils/types";
import * as StreamQueue from "../core/StreamQueue";
import * as StreamQueueBoard from "../core/StreamQueueBoard";
import * as TournamentStreamQueueRepository from "../TournamentStreamQueueRepository.server";
import { streamQueueActionSchema } from "../tournament-stream-queue-schemas";

export const action = defineAction(
	{ body: streamQueueActionSchema },
	async ({ params, body }) => {
		const { tournament, tournamentId, user } = await tournamentFromParams(
			params,
			{ for: "action" },
		);
		errorToastIfFalsy(
			tournament.isOrganizerOrStreamer(user),
			"Not an organizer or streamer",
		);
		errorToastIfFalsy(
			!tournament.ctx.isFinalized,
			"The tournament is finalized",
		);

		const entryById = (entryId: number) => {
			const entry = tournament.ctx.streamQueue.find(
				(candidate) => candidate.id === entryId,
			);
			errorToastIfFalsy(entry, "Not in the stream queue anymore");

			return entry;
		};
		const requireChannel = (channel: StreamAccount) => {
			errorToastIfFalsy(
				(tournament.ctx.castAccounts ?? []).some((castAccount) =>
					LiveStream.isSameAccount(castAccount, channel),
				),
				"Unknown cast channel",
			);
			return { platform: channel.platform, account: channel.account };
		};

		/** A stream station plays its channel's on-stream match: it stays on the station, and on stream, until it ends. */
		const requireStreamStationFree = async (channel: StreamAccount) => {
			if (!tournament.isLan) return;

			const hasStreamStation = (
				await TournamentStationRepository.findAllByTournamentId(tournamentId)
			).some(
				(station) =>
					station.castAccount &&
					LiveStream.isSameAccount(station.castAccount, channel),
			);
			errorToastIfFalsy(
				!hasStreamStation ||
					!StreamQueue.isOnStreamMatchUnfinished(
						StreamQueue.ofChannel(tournament.ctx.streamQueue, channel),
					),
				"The match on stream is still being played on the stream station",
			);
		};

		/** Entries whose hold may have changed: their teams' match pages and header statuses update. */
		let changedEntries: StreamQueue.StreamQueueEntry[] = [];

		switch (body._action) {
			case "ADD_TO_QUEUE": {
				const channel = requireChannel(body.channel);
				errorToastIfFalsy(
					tournament.matchIdToBracketIdx(body.matchId) !== null,
					"Match not found",
				);
				const matchStatus = tournament.matchStatusById(body.matchId);
				errorToastIfFalsy(
					matchStatus !== "COMPLETED",
					"The match is already over",
				);
				errorToastIfFalsy(
					!tournament.streamQueueEntryByMatchId(body.matchId),
					"The match is already in a stream queue",
				);

				const isHeld = StreamQueue.isHeldWhenQueued({
					matchStatus,
					isLan: tournament.isLan,
				});
				const pair = StreamQueueBoard.pairOfMatch(tournament, body.matchId);
				const entryId = await TournamentStreamQueueRepository.insert({
					tournamentId,
					channel,
					matchId: body.matchId,
					pair,
					isHeld,
				});
				if (isHeld) {
					changedEntries = [
						{
							...channel,
							id: entryId,
							matchId: body.matchId,
							bracketIdx: pair?.bracketIdx ?? null,
							roundNumber: pair?.roundNumber ?? null,
							teamOneId: pair?.teamOneId ?? null,
							teamTwoId: pair?.teamTwoId ?? null,
							isHeld,
							isOnStream: false,
						},
					];
				}
				break;
			}
			case "ADD_PAIR_TO_QUEUE": {
				const channel = requireChannel(body.channel);
				const pair = {
					bracketIdx: body.bracketIdx,
					roundNumber: body.roundNumber,
					teamOneId: body.teamOneId,
					teamTwoId: body.teamTwoId,
				};
				const key = StreamQueue.pairKey(pair);
				errorToastIfFalsy(
					StreamQueueBoard.queueablePairs(tournament).some(
						(queueable) => StreamQueue.pairKey(queueable.pair) === key,
					),
					"The match can't be queued",
				);
				errorToastIfFalsy(
					!tournament.ctx.streamQueue.some((entry) => {
						const entryPair = StreamQueue.pairOf(entry);
						return (
							entry.matchId === null &&
							entryPair !== null &&
							StreamQueue.pairKey(entryPair) === key
						);
					}),
					"The match is already in a stream queue",
				);

				await TournamentStreamQueueRepository.insert({
					tournamentId,
					channel,
					matchId: null,
					pair,
					isHeld: false,
				});
				break;
			}
			case "REMOVE_FROM_QUEUE": {
				const entry = entryById(body.entryId);
				await TournamentStreamQueueRepository.deleteById(entry.id);
				changedEntries = [entry];
				break;
			}
			case "MOVE_IN_QUEUE": {
				const entry = entryById(body.entryId);
				await TournamentStreamQueueRepository.moveById({
					id: entry.id,
					direction: body.direction,
				});
				break;
			}
			case "NEXT_MATCH": {
				const channel = requireChannel(body.channel);
				const channelEntries = StreamQueue.ofChannel(
					tournament.ctx.streamQueue,
					channel,
				);
				const next = StreamQueue.nextEntry(channelEntries);

				errorToastIfFalsy(next, "Nothing queued to put on stream");
				await requireStreamStationFree(channel);

				await TournamentStreamQueueRepository.putOnStreamById(next.id);
				changedEntries = [next];
				break;
			}
			case "PUT_ON_STREAM": {
				const entry = entryById(body.entryId);
				errorToastIfFalsy(
					entry.matchId !== null && entry.status !== "FLAGGED",
					"The match can't be put on stream",
				);
				await requireStreamStationFree(entry);

				await TournamentStreamQueueRepository.putOnStreamById(entry.id);
				changedEntries = [entry];
				break;
			}
			case "RELEASE": {
				const entry = entryById(body.entryId);
				await TournamentStreamQueueRepository.releaseById(entry.id);
				changedEntries = [entry];
				break;
			}
			default: {
				assertUnreachable(body);
			}
		}

		clearTournamentDataCache(tournamentId);
		if (tournament.isLan) {
			// a stream station's queue is its channel's
			notifyStationsChanged({
				tournament,
				matchIds: [
					...tournament.ctx.streamQueue.map((entry) => entry.matchId),
					body._action === "ADD_TO_QUEUE" ? body.matchId : null,
				].filter((matchId) => matchId !== null),
			});
			await autoAssignStations(tournament);
		}
		// the broadcasts feature the queues' matches, at once rather than after the throttled tournament event
		BroadcastHub.refreshTournament(tournamentId);

		const heldMatchIds = changedEntries.flatMap((entry) =>
			entry.isHeld && entry.matchId !== null ? [entry.matchId] : [],
		);
		await notifyTournamentStatusChanged(
			tournamentId,
			heldMatchIds.flatMap((matchId) => memberUserIdsOf(tournament, matchId)),
		);

		ChatSystemMessage.send([
			{ channel: tournamentChannel(tournamentId) },
			...heldMatchIds.map((matchId) => ({
				channel: tournamentMatchChannel(matchId),
			})),
		]);

		return null;
	},
);

function memberUserIdsOf(tournament: Tournament, matchId: number) {
	const bracketIdx = tournament.matchIdToBracketIdx(matchId);
	const match =
		bracketIdx !== null
			? tournament
					.bracketByIdx(bracketIdx)
					?.data.match.find((candidate) => candidate.id === matchId)
			: undefined;

	return [match?.opponent1?.id, match?.opponent2?.id].flatMap((teamId) =>
		typeof teamId === "number"
			? (tournament.teamById(teamId)?.memberUserIds ?? [])
			: [],
	);
}
