import type { CastAccount } from "~/db/tables-json";
import * as BroadcastRepository from "~/features/broadcast/BroadcastRepository.server";
import {
	ensureChatRoom,
	findProgram,
	isBroadcastOngoing,
} from "~/features/broadcast/broadcast-utils.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import * as Series from "~/features/tournament-organization/core/Series";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { notifyStationsChanged } from "~/features/tournament-stations/core/notifyStationsChanged.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import { notifyStreamQueueChanged } from "~/features/tournament-stream-queue/tournament-stream-queue-utils.server";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import { CAST_PRODUCER_RULES } from "./broadcast-cast-constants";
import * as CastChannel from "./core/CastChannel";
import * as TeamShowcase from "./core/TeamShowcase";

/**
 * The cast broadcast a user's OBS URL shows and how it mutes the capture card, by the URL's key (see `findProgram`),
 * `null` for an unknown key. `broadcast` is also `null` once its channel is no longer one of the tournament's cast
 * accounts.
 */
export async function findCastProgram(programKey: string | null) {
	const program = await findProgram(programKey);
	if (!program) return null;

	return {
		id: program.id,
		obsAudio: program.obsAudio,
		broadcast: program.shows ? castBroadcastOf(program.shows) : null,
	};
}

/**
 * The cast broadcast the user's scanner sends the games it sees to: the one their OBS URL shows, while its tournament
 * is on (see `isBroadcastOngoing`). `null` without one.
 */
export async function findScannerBroadcast(userId: number) {
	const setup = await BroadcastRepository.findProgram(userId);
	const program = await findProgram(setup?.programKey ?? null);
	const shows = program?.shows;
	if (!shows || !isBroadcastOngoing(shows.tournament)) return null;

	return castBroadcastOf(shows);
}

/**
 * The cast channel whose dashboard `/to/:id/broadcast` opens for the user: the one their OBS URL shows, the first one
 * otherwise. `null` while the tournament has no cast channels.
 */
export async function landingCastChannel({
	tournamentId,
	castAccounts,
	userId,
}: {
	tournamentId: number;
	castAccounts: CastAccount[] | null;
	userId: number;
}) {
	const channels = CastChannel.list(castAccounts);
	if (channels.length === 0) return null;

	const producedChannel =
		await BroadcastRepository.findProgramChannelByTournament({
			userId,
			tournamentId,
		});

	return (
		(producedChannel
			? channels.find((candidate) =>
					LiveStream.isSameAccount(candidate, producedChannel),
				)
			: undefined) ?? channels[0]
	);
}

/**
 * Saves the tournament's cast accounts, opening the broadcast chat room of each of their channels. The queues of
 * removed channels go, along with their stations' links: refused with an error toast while a stream station is playing
 * a match of such a queue.
 */
export async function updateCastAccounts({
	tournament,
	castAccounts,
}: {
	tournament: Tournament;
	castAccounts: CastAccount[];
}) {
	const removedEntries = tournament.ctx.streamQueue.filter(
		(entry) =>
			!castAccounts.some((castAccount) =>
				LiveStream.isSameAccount(castAccount, entry),
			),
	);

	if (tournament.isLan && removedEntries.length > 0) {
		for (const station of await TournamentStationRepository.findAllByTournamentId(
			tournament.ctx.id,
		)) {
			if (!station.castAccount) continue;

			errorToastIfFalsy(
				!StreamQueue.stationEntry(
					StreamQueue.ofChannel(removedEntries, station.castAccount),
				),
				`${station.name} is playing a match of the channel's stream queue: wait for it to end or move it off the station on the stations board`,
			);
		}
	}

	await TournamentRepository.updateCastAccounts({
		tournamentId: tournament.ctx.id,
		castAccounts,
	});

	clearTournamentDataCache(tournament.ctx.id);
	// the matches the removed channels held are released
	await notifyStreamQueueChanged(tournament, removedEntries);
	if (tournament.isLan) {
		notifyStationsChanged({
			tournament,
			matchIds: tournament.ctx.streamQueue.flatMap((entry) =>
				entry.matchId === null ? [] : [entry.matchId],
			),
		});
		await autoAssignStations(tournament);
	}

	for (const channel of CastChannel.list(castAccounts)) {
		await ensureChatRoom({
			tournament,
			channel,
			rules: CAST_PRODUCER_RULES,
		});
	}
}

type ProgramShows = NonNullable<
	NonNullable<Awaited<ReturnType<typeof findProgram>>>["shows"]
>;

function castBroadcastOf(shows: ProgramShows) {
	const channel = CastChannel.list(shows.tournament.ctx.castAccounts).find(
		(candidate) => LiveStream.isSameAccount(candidate, shows.channel),
	);
	if (!channel) return null;

	return { tournamentId: shows.tournament.ctx.id, slug: channel.slug };
}

/**
 * What the tournament's team scene can show next to a team's mode record (see `TeamShowcase.available`), along with
 * the series of its organization the tournament is an event of (with which events belong to it), `null` when none.
 */
export async function teamShowcases(tournament: Tournament) {
	const series = await seriesOfTournament(tournament);

	return {
		available: TeamShowcase.available({
			hasTeamMapPools: tournament.teamsPrePickMaps,
			hasSeries: series !== null,
		}),
		series,
	};
}

async function seriesOfTournament(tournament: Tournament) {
	const organizationId = tournament.ctx.organization?.id;
	if (!organizationId) return null;

	const organizationSeries =
		await TournamentOrganizationRepository.findAllSeriesByOrganizationIds([
			organizationId,
		]);
	const series = Series.findByEventName({
		series: organizationSeries,
		eventName: tournament.ctx.name,
	});
	if (!series) return null;

	return {
		...series,
		eventNameFilter: Series.eventNameFilter({ series, organizationSeries }),
	};
}
