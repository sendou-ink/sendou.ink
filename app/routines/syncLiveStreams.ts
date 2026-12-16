import { differenceInMinutes } from "date-fns";
import type { Tables } from "~/db/tables";
import { clearCombinedStreamsCache } from "~/features/core/streams/streams.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as LiveStreamRepository from "~/features/live-streams/LiveStreamRepository.server";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import * as PresenceEvents from "~/features/presence/core/PresenceEvents.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import { RunningTournaments } from "~/features/tournament-bracket/core/RunningTournaments.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { getStreams } from "~/modules/twitch/streams";
import { hasTwitchEnvVars } from "~/modules/twitch/utils.server";
import { getLiveStreams as getYoutubeLiveStreams } from "~/modules/youtube/streams";
import { hasYoutubeEnvVars } from "~/modules/youtube/utils.server";
import { databaseTimestampNow } from "~/utils/dates";
import { Routine } from "./routine.server";

const TOURNAMENT_STREAM_SYNC_INTERVAL_MINS = 30;
const YOUTUBE_SEARCH_INTERVAL_MINS = 20;
const YOUTUBE_SEARCH_INTERVAL_DURING_TOURNAMENTS_MINS = 10;
let lastTournamentStreamSync: Date | null = null;

export const SyncLiveStreamsRoutine = new Routine({
	name: "SyncLiveStreams",
	func: syncLiveStreams,
});

async function syncLiveStreams() {
	if (!hasTwitchEnvVars() && !hasYoutubeEnvVars()) return;

	const [twitchStreams, youtubeStreams] = await Promise.all([
		hasTwitchEnvVars() ? getStreams() : [],
		hasYoutubeEnvVars()
			? getYoutubeLiveStreams({
					searchIntervalMinutes:
						RunningTournaments.all.length > 0
							? YOUTUBE_SEARCH_INTERVAL_DURING_TOURNAMENTS_MINS
							: YOUTUBE_SEARCH_INTERVAL_MINS,
				})
			: [],
	]);

	const streams = [
		...twitchStreams.map(
			(stream): Omit<LiveStreamRow, "userId"> => ({
				platform: "TWITCH",
				account: stream.twitchUserName,
				videoId: null,
				viewerCount: stream.viewerCount,
				thumbnailUrl: stream.thumbnailUrl,
			}),
		),
		...youtubeStreams.map(
			(stream): Omit<LiveStreamRow, "userId"> => ({
				platform: "YOUTUBE",
				account: stream.channelId,
				videoId: stream.videoId,
				viewerCount: stream.viewerCount,
				thumbnailUrl: stream.thumbnailUrl,
			}),
		),
	];

	if (streams.length === 0) {
		await LiveStreamRepository.replaceAll([]);
		clearCombinedStreamsCache();
		await PresenceEvents.refreshStreaming();
		return;
	}

	const accountToUserId = await streamAccountToUserId(streams);
	const liveStreams = streams.map(
		(stream): LiveStreamRow => ({
			...stream,
			userId: accountToUserId.get(LiveStream.key(stream)) ?? null,
		}),
	);

	await LiveStreamRepository.replaceAll(liveStreams);
	clearCombinedStreamsCache();
	await PresenceEvents.refreshStreaming();

	await syncTournamentStreams(liveStreams);
}

type LiveStreamRow = Omit<Tables["LiveStream"], "id">;

async function streamAccountToUserId(streams: StreamAccount[]) {
	const users = await UserRepository.findIdsByStreamAccounts({
		twitchNames: streams
			.filter((stream) => stream.platform === "TWITCH")
			.map((stream) => stream.account),
		youtubeIds: streams
			.filter((stream) => stream.platform === "YOUTUBE")
			.map((stream) => stream.account),
	});

	const result = new Map<string, number>();
	for (const user of users) {
		if (user.twitch) {
			result.set(
				LiveStream.key({ platform: "TWITCH", account: user.twitch }),
				user.id,
			);
		}
		if (user.youtubeId) {
			result.set(
				LiveStream.key({ platform: "YOUTUBE", account: user.youtubeId }),
				user.id,
			);
		}
	}

	return result;
}

async function syncTournamentStreams(liveStreams: LiveStreamRow[]) {
	const tournamentStreams = await findTournamentStreams(
		RunningTournaments.all.map((tournament) => tournament.ctx),
		liveStreams,
	);

	const timestamp = databaseTimestampNow();
	await LiveStreamRepository.insertTournamentStreamViewerCounts(
		tournamentStreams.map((stream) => ({ ...stream, timestamp })),
	);

	await insertTournamentStreamersThrottled(tournamentStreams);
}

/** Live streams of the tournaments' participants and cast accounts, one per account and tournament. */
async function findTournamentStreams(
	tournaments: Array<Pick<Tournament["ctx"], "id" | "castAccounts">>,
	liveStreams: LiveStreamRow[],
) {
	const viewerCountByKey = new Map(
		liveStreams.map((stream) => [LiveStream.key(stream), stream.viewerCount]),
	);

	const result = new Map<
		string,
		StreamAccount & {
			userId: number | null;
			tournamentId: number;
			viewerCount: number;
		}
	>();
	const addIfLive = (
		stream: StreamAccount & { userId: number | null; tournamentId: number },
	) => {
		const viewerCount = viewerCountByKey.get(LiveStream.key(stream));
		const resultKey = `${stream.tournamentId}-${LiveStream.key(stream)}`;
		if (viewerCount === undefined || result.has(resultKey)) return;

		result.set(resultKey, {
			userId: stream.userId,
			tournamentId: stream.tournamentId,
			platform: stream.platform,
			account: stream.account,
			viewerCount,
		});
	};

	const participants = await TournamentRepository.findParticipantStreamAccounts(
		tournaments.map((tournament) => tournament.id),
	);

	for (const participant of participants) {
		for (const streamAccount of participant.streamAccounts) {
			addIfLive({
				...streamAccount,
				userId: participant.userId,
				tournamentId: participant.tournamentId,
			});
		}
	}

	for (const tournament of tournaments) {
		for (const castAccount of tournament.castAccounts ?? []) {
			addIfLive({
				platform: castAccount.platform,
				account: castAccount.account,
				userId: null,
				tournamentId: tournament.id,
			});
		}
	}

	return Array.from(result.values());
}

async function insertTournamentStreamersThrottled(
	tournamentStreams: Awaited<ReturnType<typeof findTournamentStreams>>,
) {
	const now = new Date();
	if (
		lastTournamentStreamSync &&
		differenceInMinutes(now, lastTournamentStreamSync) <
			TOURNAMENT_STREAM_SYNC_INTERVAL_MINS
	) {
		return;
	}

	await LiveStreamRepository.insertTournamentStreamers(
		tournamentStreams.map((stream) => ({
			userId: stream.userId,
			tournamentId: stream.tournamentId,
			platform: stream.platform,
			account: stream.account,
		})),
	);
	lastTournamentStreamSync = now;
}
