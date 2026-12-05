import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import {
	clearTournamentDataCache,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { notifyStationsChanged } from "~/features/tournament-stations/core/notifyStationsChanged.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { defineAction } from "~/form/define-action.server";
import { DuplicateEntryError } from "~/utils/errors";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import { assertUnreachable } from "~/utils/types";
import * as StreamQueue from "../core/StreamQueue";
import * as StreamQueueBoard from "../core/StreamQueueBoard";
import * as TournamentStreamQueueRepository from "../TournamentStreamQueueRepository.server";
import { streamQueueActionSchema } from "../tournament-stream-queue-schemas";
import { notifyStreamQueueChanged } from "../tournament-stream-queue-utils.server";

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
		/** The channel as the tournament has it: its queue is matched by the exact account in the database. */
		const requireChannel = (channel: StreamAccount) => {
			const castAccount = (tournament.ctx.castAccounts ?? []).find(
				(candidate) => LiveStream.isSameAccount(candidate, channel),
			);
			errorToastIfFalsy(castAccount, "Unknown cast channel");

			return { platform: castAccount.platform, account: castAccount.account };
		};

		/** Whether a LAN station plays the channel's queue: the match it plays is on stream by itself, and stays until it ends. */
		const hasStreamStation = async (channel: StreamAccount) => {
			if (!tournament.isLan) return false;

			return (
				await TournamentStationRepository.findAllByTournamentId(tournamentId)
			).some(
				(station) =>
					station.castAccount &&
					LiveStream.isSameAccount(station.castAccount, channel),
			);
		};
		/** The entry the channel's stream station is busy with, if it has a station. */
		const stationEntryOf = async (channel: StreamAccount) =>
			(await hasStreamStation(channel))
				? StreamQueue.stationEntry(
						StreamQueue.ofChannel(tournament.ctx.streamQueue, channel),
					)
				: undefined;

		/** Entries added, removed, released or put on stream: their match pages update, and their teams' header statuses if held. */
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
					!tournament.matchWillNotBePlayed(body.matchId),
					"The match won't be played",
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
				const entryId = await insertOrDuplicateToast({
					tournamentId,
					channel,
					matchId: body.matchId,
					pair,
					isHeld,
				});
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
				errorToastIfFalsy(
					(await stationEntryOf(entry))?.id !== entry.id,
					"The match is being played on the stream station: move it off the station on the stations board",
				);

				await TournamentStreamQueueRepository.deleteById(entry.id);
				changedEntries = [entry];
				break;
			}
			case "MOVE_IN_QUEUE": {
				const entry = entryById(body.entryId);
				const played = await stationEntryOf(entry);
				if (played && !played.isOnStream) {
					const queued = StreamQueue.ofChannel(
						tournament.ctx.streamQueue,
						entry,
					).filter((candidate) => !candidate.isOnStream);
					const idx = queued.indexOf(entry);
					const swapped = queued[body.direction === "UP" ? idx - 1 : idx + 1];
					errorToastIfFalsy(
						played.id !== entry.id && played.id !== swapped?.id,
						"The match being played on the stream station keeps its place",
					);
				}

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
				const onStream = channelEntries.find((entry) => entry.isOnStream);
				// pressed twice, or by two people at once
				if (onStream?.matchId === body.matchId) return null;

				errorToastIfFalsy(
					!(await hasStreamStation(channel)),
					"The stream station's matches go on stream by themselves",
				);

				const next = StreamQueue.nextEntry(channelEntries);

				errorToastIfFalsy(next, "Nothing queued to put on stream");
				errorToastIfFalsy(
					next.matchId === body.matchId,
					"The stream queue changed, check which match is next",
				);
				errorToastIfFalsy(
					next.status !== "WAITING_FOR_TEAMS",
					"The next match is still waiting for its teams: move a match that can be played above it, or wait",
				);
				await TournamentStreamQueueRepository.putOnStreamById(next.id);
				changedEntries = onStream ? [next, onStream] : [next];
				break;
			}
			case "PUT_ON_STREAM": {
				const entry = entryById(body.entryId);
				if (entry.isOnStream) return null;

				errorToastIfFalsy(
					entry.matchId !== null && entry.status !== "FLAGGED",
					"The match can't be put on stream",
				);
				errorToastIfFalsy(
					entry.status !== "WAITING_FOR_TEAMS",
					"The match is still waiting for its teams: it can go on stream once they can play it",
				);
				errorToastIfFalsy(
					!(await hasStreamStation(entry)),
					"The stream station's matches go on stream by themselves",
				);

				const onStream = StreamQueue.ofChannel(
					tournament.ctx.streamQueue,
					entry,
				).find((candidate) => candidate.isOnStream);
				await TournamentStreamQueueRepository.putOnStreamById(entry.id);
				changedEntries = onStream ? [entry, onStream] : [entry];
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

		clearTournamentDataCache(tournamentId, { keepRosters: true });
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
		await notifyStreamQueueChanged(tournament, changedEntries);

		return null;
	},
);

async function insertOrDuplicateToast(
	args: Parameters<typeof TournamentStreamQueueRepository.insert>[0],
) {
	try {
		return await TournamentStreamQueueRepository.insert(args);
	} catch (error) {
		if (error instanceof DuplicateEntryError) {
			errorToast("The match is already in a stream queue");
		}
		throw error;
	}
}
