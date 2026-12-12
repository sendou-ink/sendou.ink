import * as R from "remeda";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamPlatform } from "~/features/live-streams/live-streams-constants";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import { cachedStreams } from "~/features/sendouq-streams/core/streams.server";
import type {
	Tournament,
	TournamentStream,
} from "~/features/tournament-bracket/core/Tournament";
import * as UserActivity from "~/features/user-activity/core/UserActivity.server";
import {
	type FriendActivityType,
	SENDOUQ_ACTIVITY_LABEL,
} from "./friends-constants";

export interface FriendActivity {
	type: FriendActivityType | null;
	subtitle: string | null;
	badge: string | null;
	matchId: number | null;
	tournamentId: number | null;
	lobbyId: number | null;
	/** Set when the friend's current match can be watched, making the activity show up as "LIVE". */
	stream: FriendActivityStream | null;
}

interface FriendActivityStream {
	url: string;
	platform: StreamPlatform;
}

interface FriendActivityRow {
	id: number;
	tournamentId: number | null;
	tournamentName: string | null;
	teamMemberCount: number | null;
	tournamentMinTeamSize: number | null;
}

/**
 * Fetches once per request what resolving the activity of the viewer's friends (and team members) needs and returns
 * the resolver of a single friend's row.
 */
export async function friendActivityResolver({
	viewerId,
	friendIds,
}: {
	viewerId: number;
	friendIds: number[];
}) {
	const sendouQMatchStreams = await resolveSendouQMatchStreams();
	const upcomingLobbies = await resolveUpcomingLobbiesOfFriends(viewerId);
	const visibleLobbies = await resolveVisibleActiveLobbiesOfFriends({
		viewerId,
		friendIds,
	});

	return (row: FriendActivityRow): FriendActivity => {
		const activity = resolveFriendActivity({
			friendId: row.id,
			tournamentId: row.tournamentId,
			tournamentName: row.tournamentName,
			teamMemberCount: row.teamMemberCount,
			tournamentMinTeamSize: row.tournamentMinTeamSize,
			sendouQMatchStreams,
			visibleLobbies,
			upcomingLobby: upcomingLobbies.get(row.id),
		});

		return {
			...activity,
			tournamentId: activity.tournamentId ?? row.tournamentId,
		};
	};
}

/** The soonest upcoming lobby each friend of the viewer signed up for that the viewer may see and join, keyed by friend id. See `LobbyRepository.findAllUpcomingOfFriendsByUserId` for which lobbies count. */
async function resolveUpcomingLobbiesOfFriends(viewerId: number) {
	const rows = await LobbyRepository.findAllUpcomingOfFriendsByUserId(viewerId);

	const result = new Map<number, (typeof rows)[number]>();
	for (const row of rows.toSorted((a, b) => a.startsAt - b.startsAt)) {
		if (!result.has(row.friendId)) result.set(row.friendId, row);
	}

	return result;
}

/** Lobbies the friends are present in that the viewer may see, keyed by id. */
async function resolveVisibleActiveLobbiesOfFriends({
	viewerId,
	friendIds,
}: {
	viewerId: number;
	friendIds: number[];
}) {
	const lobbyIds = R.unique(
		friendIds.flatMap((friendId) => {
			const lobby = UserActivity.resolve(friendId).lobby;

			return lobby ? [lobby.lobbyId] : [];
		}),
	);

	const lobbies = await LobbyRepository.findAllVisible({
		userId: viewerId,
		lobbyIds,
	});

	return new Map(lobbies.map((lobby) => [lobby.id, lobby]));
}

type VisibleLobby = Awaited<
	ReturnType<typeof LobbyRepository.findAllVisible>
>[number];

/** Stream of each ongoing SendouQ match, keyed by match id. */
async function resolveSendouQMatchStreams() {
	const streams = await cachedStreams();

	const result = new Map<number, FriendActivityStream>();
	for (const { match, streams: playerStreams } of streams) {
		if (result.has(match.id)) continue;

		result.set(match.id, toActivityStream(playerStreams[0]));
	}

	return result;
}

/**
 * What a friend is currently doing: an ongoing SendouQ match, a full SendouQ group looking for one or a tournament
 * match first, then being in a lobby the viewer isn't in (joinable when it has a free spot), then looking for members
 * and last an upcoming lobby the viewer could join.
 */
function resolveFriendActivity({
	friendId,
	tournamentId,
	tournamentName,
	teamMemberCount,
	tournamentMinTeamSize,
	sendouQMatchStreams,
	visibleLobbies,
	upcomingLobby,
}: {
	friendId: number;
	tournamentId: number | null;
	tournamentName: string | null;
	teamMemberCount: number | null;
	tournamentMinTeamSize: number | null;
	sendouQMatchStreams: ReadonlyMap<number, FriendActivityStream>;
	/** Lobbies the viewer may see, see `resolveVisibleActiveLobbiesOfFriends` */
	visibleLobbies: ReadonlyMap<number, VisibleLobby>;
	/** Upcoming lobby the friend signed up for, visible to the viewer, see `LobbyRepository.findAllUpcomingOfFriendsByUserId` */
	upcomingLobby?: {
		lobbyId: number;
		lobbyName: string;
		participantCount: number | null;
		roomSize: number;
	};
}): FriendActivity {
	const activity = UserActivity.resolve(friendId);
	const ownGroup = activity.sendouq?.group;

	if (ownGroup?.matchId) {
		return {
			type: "SENDOUQ_MATCH",
			subtitle: SENDOUQ_ACTIVITY_LABEL,
			badge: null,
			matchId: ownGroup.matchId,
			tournamentId: null,
			lobbyId: null,
			stream: sendouQMatchStreams.get(ownGroup.matchId) ?? null,
		};
	}

	if (
		ownGroup &&
		ownGroup.members.length >= FULL_GROUP_SIZE &&
		ownGroup.status !== "PREPARING" &&
		!activity.sendouq?.expired
	) {
		return {
			type: "SENDOUQ_LOOKING",
			subtitle: SENDOUQ_ACTIVITY_LABEL,
			badge: null,
			matchId: null,
			tournamentId: null,
			lobbyId: null,
			stream: null,
		};
	}

	const tournamentActivity = resolveTournamentActivity(activity, friendId);
	if (tournamentActivity) return tournamentActivity;

	const presentLobby = activity.lobby
		? visibleLobbies.get(activity.lobby.lobbyId)
		: undefined;
	if (activity.lobby && presentLobby && !presentLobby.isUserParticipant) {
		return {
			type: presentLobby.hasOpenSlot ? "LOBBY" : "LOBBY_PLAYING",
			subtitle: activity.lobby.lobbyName,
			badge: presentLobby.hasOpenSlot
				? `${presentLobby.playerCount}/${presentLobby.roomSize}`
				: null,
			matchId: null,
			tournamentId: null,
			lobbyId: activity.lobby.lobbyId,
			stream: null,
		};
	}

	if (
		ownGroup &&
		ownGroup.members.length < FULL_GROUP_SIZE &&
		!activity.sendouq?.expired
	) {
		return {
			type: "SENDOUQ",
			subtitle: SENDOUQ_ACTIVITY_LABEL,
			badge: `${ownGroup.members.length}/${FULL_GROUP_SIZE}`,
			matchId: null,
			tournamentId: null,
			lobbyId: null,
			stream: null,
		};
	}

	if (tournamentName) {
		return {
			type: "TOURNAMENT_SUB",
			subtitle: tournamentName,
			badge: `${teamMemberCount ?? 1}/${tournamentMinTeamSize ?? FULL_GROUP_SIZE}`,
			matchId: null,
			tournamentId,
			lobbyId: null,
			stream: null,
		};
	}

	if (upcomingLobby) {
		return {
			type: "LOBBY_UPCOMING",
			subtitle: upcomingLobby.lobbyName,
			badge: `${upcomingLobby.participantCount ?? 1}/${upcomingLobby.roomSize}`,
			matchId: null,
			tournamentId: null,
			lobbyId: upcomingLobby.lobbyId,
			stream: null,
		};
	}

	return {
		type: null,
		subtitle: null,
		badge: null,
		matchId: null,
		tournamentId: null,
		lobbyId: null,
		stream: null,
	};
}

function resolveTournamentActivity(
	activity: UserActivity.UserActivity,
	friendId: number,
): FriendActivity | null {
	for (const { tournament, status } of activity.tournaments) {
		if (
			status.type === "CHECKIN" ||
			!UserActivity.TOURNAMENT_STATUS_IS_IN_PROGRESS[status.type]
		) {
			continue;
		}

		const isInMatch = status.type === "MATCH";

		return {
			type: isInMatch ? "TOURNAMENT_MATCH" : "TOURNAMENT_WAITING",
			subtitle: tournament.ctx.name,
			badge: null,
			matchId: isInMatch ? status.matchId : null,
			tournamentId: tournament.ctx.id,
			lobbyId: null,
			stream: isInMatch
				? tournamentMatchStream({
						tournament,
						friendId,
						matchId: status.matchId,
						opponentId: status.opponentId,
					})
				: null,
		};
	}

	return null;
}

/** Where the friend's tournament match can be watched, preferring the view showing them best: own stream, teammate's, official cast, opponent's. */
function tournamentMatchStream({
	tournament,
	friendId,
	matchId,
	opponentId,
}: {
	tournament: Tournament;
	friendId: number;
	matchId: number;
	opponentId: number;
}) {
	const streamingParticipants = tournament.streamingParticipants;
	const ownTeamUserIds =
		tournament.teamMemberOfByUser({ id: friendId })?.memberUserIds ?? [];

	const stream =
		participantStream(
			ownTeamUserIds.filter((userId) => userId === friendId),
			streamingParticipants,
		) ??
		participantStream(
			ownTeamUserIds.filter((userId) => userId !== friendId),
			streamingParticipants,
		) ??
		liveCastStream(tournament, matchId) ??
		participantStream(
			tournament.teamById(opponentId)?.memberUserIds ?? [],
			streamingParticipants,
		);

	return stream ? toActivityStream(stream) : null;
}

/** Stream of the account casting the match, only when it is actually streaming right now. */
function liveCastStream(tournament: Tournament, matchId: number) {
	const castAccount = tournament.castChannelOfMatch(matchId);
	if (!castAccount) return null;

	return (
		tournament.streams.find((stream) =>
			LiveStream.isSameAccount(stream, castAccount),
		) ?? null
	);
}

function participantStream(
	userIds: number[],
	streamingParticipants: ReadonlyMap<number, TournamentStream>,
) {
	for (const userId of userIds) {
		const stream = streamingParticipants.get(userId);
		if (stream) return stream;
	}

	return null;
}

function toActivityStream(
	stream: Parameters<typeof LiveStream.url>[0],
): FriendActivityStream {
	return { url: LiveStream.url(stream), platform: stream.platform };
}
