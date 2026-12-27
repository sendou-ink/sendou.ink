"use server";

import { reload } from "@solidjs/web";
import * as v from "valibot";
import * as broadcastCastQueries from "~/features/broadcast-cast/api/broadcast-cast-queries";
import { updateCastAccounts as saveCastAccounts } from "~/features/broadcast-cast/broadcast-cast-utils.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import { castAccountsFormSchema } from "~/features/tournament-admin/tournament-admin-staff-schemas";
import { resolvedCastAccountsSchema } from "~/features/tournament-admin/tournament-admin-staff-schemas.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as tournamentMatchQueries from "~/features/tournament-match/api/tournament-match-queries";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { notifyStationsChanged } from "~/features/tournament-stations/core/notifyStationsChanged.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { fieldErrorsFromIssues } from "~/form/parse.server";
import { DuplicateEntryError } from "~/utils/errors";
import { errorToast, errorToastIfFalsy } from "~/utils/toasts.server";
import * as StreamQueue from "../core/StreamQueue";
import * as StreamQueueBoard from "../core/StreamQueueBoard";
import * as TournamentStreamQueueRepository from "../TournamentStreamQueueRepository.server";
import {
	addPairToQueueSchema,
	addToQueueSchema,
	moveInQueueSchema,
	nextMatchSchema,
	streamQueueEntryRefSchema,
} from "../tournament-stream-queue-schemas";
import { notifyStreamQueueChanged } from "../tournament-stream-queue-utils.server";
import * as queries from "./tournament-stream-queue-queries";

/**
 * What a stream queue change refreshes on each page calling these: the admin stream tab, the stream queue dialog
 * (broadcast dashboard) and the match page's admin tab, all of them showing the tournament's queues too.
 */
const STREAM_QUEUE_KEYS = [
	queries.tournamentAdminStream.key,
	queries.streamQueueBoard.key,
	tournamentMatchQueries.tournamentMatchDetails.key,
	tournamentQueries.tournamentLayout.key,
	broadcastCastQueries.broadcastDashboard.key,
];

/**
 * Queues a match that will still be played on the channel's stream queue, by an organizer or streamer. One queued
 * before its teams can play it is held, so they don't start it off stream.
 */
export const addToQueue = defineMutation(addToQueueSchema, async (input) =>
	withStreamQueueChange(input.tournamentId, async (tournament) => {
		const channel = requireChannel(tournament, input.channel);
		errorToastIfFalsy(
			tournament.matchIdToBracketIdx(input.matchId) !== null,
			"Match not found",
		);
		const matchStatus = tournament.matchStatusById(input.matchId);
		errorToastIfFalsy(matchStatus !== "COMPLETED", "The match is already over");
		errorToastIfFalsy(
			!tournament.matchWillNotBePlayed(input.matchId),
			"The match won't be played",
		);
		errorToastIfFalsy(
			!tournament.streamQueueEntryByMatchId(input.matchId),
			"The match is already in a stream queue",
		);

		const isHeld = StreamQueue.isHeldWhenQueued({
			matchStatus,
			isLan: tournament.isLan,
		});
		const pair = StreamQueueBoard.pairOfMatch(tournament, input.matchId);
		const entryId = await insertOrDuplicateToast({
			tournamentId: tournament.ctx.id,
			channel,
			matchId: input.matchId,
			pair,
			isHeld,
		});

		return {
			changedEntries: [
				{
					...channel,
					id: entryId,
					matchId: input.matchId,
					bracketIdx: pair?.bracketIdx ?? null,
					roundNumber: pair?.roundNumber ?? null,
					teamOneId: pair?.teamOneId ?? null,
					teamTwoId: pair?.teamTwoId ?? null,
					isHeld,
					isOnStream: false,
				},
			],
			addedMatchId: input.matchId,
		};
	}),
);

/** Queues a pair of teams of a round whose match isn't created yet, linked to the match once it is. */
export const addPairToQueue = defineMutation(
	addPairToQueueSchema,
	async (input) =>
		withStreamQueueChange(input.tournamentId, async (tournament) => {
			const channel = requireChannel(tournament, input.channel);
			const pair = {
				bracketIdx: input.bracketIdx,
				roundNumber: input.roundNumber,
				teamOneId: input.teamOneId,
				teamTwoId: input.teamTwoId,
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
				tournamentId: tournament.ctx.id,
				channel,
				matchId: null,
				pair,
				isHeld: false,
			});

			return { changedEntries: [] };
		}),
);

/** Takes an entry off its stream queue (or off stream), unless a stream station is playing its match. */
export const removeFromQueue = defineMutation(
	streamQueueEntryRefSchema,
	async (input) =>
		withStreamQueueChange(input.tournamentId, async (tournament) => {
			const entry = entryById(tournament, input.entryId);
			errorToastIfFalsy(
				(await stationEntryOf(tournament, entry))?.id !== entry.id,
				"The match is being played on the stream station: move it off the station on the stations board",
			);

			await TournamentStreamQueueRepository.deleteById(entry.id);

			return { changedEntries: [entry] };
		}),
);

/** Swaps an entry with the one above or below it, the match a stream station plays keeping its place. */
export const moveInQueue = defineMutation(moveInQueueSchema, async (input) =>
	withStreamQueueChange(input.tournamentId, async (tournament) => {
		const entry = entryById(tournament, input.entryId);
		const played = await stationEntryOf(tournament, entry);
		if (played && !played.isOnStream) {
			const queued = StreamQueue.ofChannel(
				tournament.ctx.streamQueue,
				entry,
			).filter((candidate) => !candidate.isOnStream);
			const idx = queued.indexOf(entry);
			const swapped = queued[input.direction === "UP" ? idx - 1 : idx + 1];
			errorToastIfFalsy(
				played.id !== entry.id && played.id !== swapped?.id,
				"The match being played on the stream station keeps its place",
			);
		}

		await TournamentStreamQueueRepository.moveById({
			id: entry.id,
			direction: input.direction,
		});

		return { changedEntries: [] };
	}),
);

/**
 * Puts the channel's next match on stream, the one shown as next when pressed: pressed twice (or by two people at
 * once) it changes nothing. Not for a channel with a stream station, whose matches go on stream by themselves.
 */
export const nextMatch = defineMutation(nextMatchSchema, async (input) =>
	withStreamQueueChange(input.tournamentId, async (tournament) => {
		const channel = requireChannel(tournament, input.channel);
		const channelEntries = StreamQueue.ofChannel(
			tournament.ctx.streamQueue,
			channel,
		);
		const onStream = channelEntries.find((entry) => entry.isOnStream);
		if (onStream?.matchId === input.matchId) return null;

		errorToastIfFalsy(
			!(await hasStreamStation(tournament, channel)),
			"The stream station's matches go on stream by themselves",
		);

		const next = StreamQueue.nextEntry(channelEntries);

		errorToastIfFalsy(next, "Nothing queued to put on stream");
		errorToastIfFalsy(
			next.matchId === input.matchId,
			"The stream queue changed, check which match is next",
		);
		errorToastIfFalsy(
			next.status !== "WAITING_FOR_TEAMS",
			"The next match is still waiting for its teams: move a match that can be played above it, or wait",
		);
		await TournamentStreamQueueRepository.putOnStreamById(next.id);

		return { changedEntries: onStream ? [next, onStream] : [next] };
	}),
);

/** Puts a queued match its teams can play on stream, ahead of the queue. */
export const putOnStream = defineMutation(
	streamQueueEntryRefSchema,
	async (input) =>
		withStreamQueueChange(input.tournamentId, async (tournament) => {
			const entry = entryById(tournament, input.entryId);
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
				!(await hasStreamStation(tournament, entry)),
				"The stream station's matches go on stream by themselves",
			);

			const onStream = StreamQueue.ofChannel(
				tournament.ctx.streamQueue,
				entry,
			).find((candidate) => candidate.isOnStream);
			await TournamentStreamQueueRepository.putOnStreamById(entry.id);

			return { changedEntries: onStream ? [entry, onStream] : [entry] };
		}),
);

/** Lets the teams of a held match play it off stream. */
export const release = defineMutation(
	streamQueueEntryRefSchema,
	async (input) =>
		withStreamQueueChange(input.tournamentId, async (tournament) => {
			const entry = entryById(tournament, input.entryId);
			await TournamentStreamQueueRepository.releaseById(entry.id);

			return { changedEntries: [entry] };
		}),
);

/**
 * Saves the tournament's cast accounts from the admin stream tab, by an organizer: YouTube channels resolved (an
 * unknown one is a field error), the queues of removed channels going with them.
 */
export const updateCastAccounts = defineFormMutation(
	castAccountsFormSchema,
	async (values) => {
		const { tournament } = await tournamentFromParams(
			{ id: String(values.tournamentId) },
			{ for: "organizer" },
		);

		const resolved = await v.safeParseAsync(
			resolvedCastAccountsSchema({
				currentCastAccounts: tournament.ctx.castAccounts ?? [],
			}),
			values,
		);
		if (!resolved.success) {
			return fieldErrors(fieldErrorsFromIssues([...resolved.issues]));
		}

		await saveCastAccounts({
			tournament,
			castAccounts: resolved.output.castAccounts,
		});

		return reload({
			revalidate: [
				queries.tournamentAdminStream.key,
				tournamentQueries.tournamentLayout.key,
				// a removed channel's pages, when gone back to
				broadcastCastQueries.broadcastLanding.key,
				broadcastCastQueries.broadcastDashboard.key,
				broadcastCastQueries.broadcastDesign.key,
			],
		});
	},
);

/**
 * Runs a stream queue change of an organizer or streamer of an unfinalized tournament. `run` answers with the entries
 * added, removed, released or put on stream (their match pages update, their teams' header statuses if held), or
 * `null` when it changed nothing.
 */
async function withStreamQueueChange(
	tournamentId: number,
	run: (tournament: Tournament) => Promise<{
		changedEntries: StreamQueue.StreamQueueEntry[];
		addedMatchId?: number;
	} | null>,
) {
	const { tournament, user } = await tournamentFromParams(
		{ id: String(tournamentId) },
		{ for: "action" },
	);
	errorToastIfFalsy(
		tournament.isOrganizerOrStreamer(user),
		"Not an organizer or streamer",
	);
	errorToastIfFalsy(!tournament.ctx.isFinalized, "The tournament is finalized");

	const changed = await run(tournament);
	if (!changed) return reload({ revalidate: STREAM_QUEUE_KEYS });

	clearTournamentDataCache(tournament.ctx.id, { keepRosters: true });
	if (tournament.isLan) {
		// a stream station's queue is its channel's
		notifyStationsChanged({
			tournament,
			matchIds: [
				...tournament.ctx.streamQueue.map((entry) => entry.matchId),
				changed.addedMatchId ?? null,
			].filter((matchId) => matchId !== null),
		});
		await autoAssignStations(tournament);
	}
	await notifyStreamQueueChanged(tournament, changed.changedEntries);

	return reload({ revalidate: STREAM_QUEUE_KEYS });
}

function entryById(tournament: Tournament, entryId: number) {
	const entry = tournament.ctx.streamQueue.find(
		(candidate) => candidate.id === entryId,
	);
	errorToastIfFalsy(entry, "Not in the stream queue anymore");

	return entry;
}

/** The channel as the tournament has it: its queue is matched by the exact account in the database. */
function requireChannel(tournament: Tournament, channel: StreamAccount) {
	const castAccount = (tournament.ctx.castAccounts ?? []).find((candidate) =>
		LiveStream.isSameAccount(candidate, channel),
	);
	errorToastIfFalsy(castAccount, "Unknown cast channel");

	return { platform: castAccount.platform, account: castAccount.account };
}

/** Whether a LAN station plays the channel's queue: the match it plays is on stream by itself, and stays until it ends. */
async function hasStreamStation(
	tournament: Tournament,
	channel: StreamAccount,
) {
	if (!tournament.isLan) return false;

	return (
		await TournamentStationRepository.findAllByTournamentId(tournament.ctx.id)
	).some(
		(station) =>
			station.castAccount &&
			LiveStream.isSameAccount(station.castAccount, channel),
	);
}

/** The entry the channel's stream station is busy with, if it has a station. */
async function stationEntryOf(tournament: Tournament, channel: StreamAccount) {
	return (await hasStreamStation(tournament, channel))
		? StreamQueue.stationEntry(
				StreamQueue.ofChannel(tournament.ctx.streamQueue, channel),
			)
		: undefined;
}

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
