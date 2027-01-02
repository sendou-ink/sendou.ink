import * as R from "remeda";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as LiveStreamRepository from "~/features/live-streams/LiveStreamRepository.server";
import type { StreamPlatform } from "~/features/live-streams/live-streams-constants";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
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
	/** The friend's own live stream, watchable from the friend menu. */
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
	const streams = await LiveStreamRepository.findMostViewedByUserIds(friendIds);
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
			visibleLobbies,
			upcomingLobby: upcomingLobbies.get(row.id),
		});
		const stream = streams.get(row.id);

		return {
			...activity,
			tournamentId: activity.tournamentId ?? row.tournamentId,
			stream: stream
				? { url: LiveStream.url(stream), platform: stream.platform }
				: null,
		};
	};
}

/** The soonest upcoming lobby each friend of the viewer signed up for that the viewer may see and join, keyed by friend id. See `LobbyRepository.findAllUpcomingOfFriendsByUserId` for which lobbies count. */
async function resolveUpcomingLobbiesOfFriends(viewerId: number) {
	const rows = await LobbyRepository.findAllUpcomingOfFriendsByUserId(viewerId);

	const result = new Map<number, (typeof rows)[number]>();
	for (const row of rows.toSorted((a, b) =>
		Temporal.Instant.compare(a.startsAt, b.startsAt),
	)) {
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
	visibleLobbies,
	upcomingLobby,
}: {
	friendId: number;
	tournamentId: number | null;
	tournamentName: string | null;
	teamMemberCount: number | null;
	tournamentMinTeamSize: number | null;
	/** Lobbies the viewer may see, see `resolveVisibleActiveLobbiesOfFriends` */
	visibleLobbies: ReadonlyMap<number, VisibleLobby>;
	/** Upcoming lobby the friend signed up for, visible to the viewer, see `LobbyRepository.findAllUpcomingOfFriendsByUserId` */
	upcomingLobby?: {
		lobbyId: number;
		lobbyName: string;
		participantCount: number | null;
		roomSize: number;
	};
}): Omit<FriendActivity, "stream"> {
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
		};
	}

	const tournamentActivity = resolveTournamentActivity(activity);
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
		};
	}

	return {
		type: null,
		subtitle: null,
		badge: null,
		matchId: null,
		tournamentId: null,
		lobbyId: null,
	};
}

function resolveTournamentActivity(
	activity: UserActivity.UserActivity,
): Omit<FriendActivity, "stream"> | null {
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
		};
	}

	return null;
}
