import { cachified } from "@epic-web/cachified";
import { addDays } from "date-fns";
import * as R from "remeda";
import * as ExternalStreamRepository from "~/features/admin/ExternalStreamRepository.server";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import * as AvailabilityRepository from "~/features/availability/AvailabilityRepository.server";
import * as Availability from "~/features/availability/core/Availability";
import * as Bans from "~/features/ban/core/Bans.server";
import * as UserEvents from "~/features/calendar/core/UserEvents.server";
import {
	COMBINED_STREAMS_KEY,
	fetchRunningTournamentStreams,
	getLiveTournamentStreamAccounts,
	getLiveTournamentStreams,
	getUpcomingLeagueCastStreams,
	type SidebarStream,
} from "~/features/core/streams/streams.server";
import * as FriendRepository from "~/features/friends/FriendRepository.server";
import type { FriendActivityType } from "~/features/friends/friends-constants";
import {
	type FriendActivity,
	friendActivityResolver,
} from "~/features/friends/friends-utils.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as LiveStreamRepository from "~/features/live-streams/LiveStreamRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as PresenceStore from "~/features/presence/core/PresenceStore.server";
import type { PresenceStatus } from "~/features/presence/presence-types";
import { getSendouQSidebarStreams } from "~/features/sendouq-streams/core/streams.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import {
	type TournamentTierNumber,
	WORST_TIER_NUMBER,
} from "~/features/tournament/core/tiering";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { cache, ttl } from "~/utils/cache.server";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import type { CommonUser } from "~/utils/kysely.server";
import { avatarUrl, BLANK_IMAGE_URL, teamPage, userPage } from "~/utils/urls";
import * as StreamRanking from "./StreamRanking";

type SidebarFriend = {
	id: number;
	name: string;
	avatar: CommonUser["avatar"];
	url: string;
	subtitle: string;
	badge: string | null;
	activityType: FriendActivityType | null;
	matchId: number | null;
	tournamentId: number | null;
	lobbyId: number | null;
	stream: FriendActivity["stream"];
	/** Mutual friend rather than a team member shown alongside them. */
	isFriend: boolean;
	isPinned: boolean;
	/** Status when the query ran, the client orders by the live one once it knows it. */
	presence: PresenceStatus;
};

/** A team or organization of the user, listed in the top nav's Menu */
type SidebarMembership = {
	key: `team-${number}` | `org-${number}`;
	name: string;
	url: string;
	logoUrl: string | null;
};

const MAX_EVENTS_VISIBLE = 5;
const MAX_STREAMS_VISIBLE = 5;
const UPCOMING_TOURNAMENT_WINDOW_DAYS = 3;

export const EMPTY_SIDEBAR_DATA = {
	events: [] as UserEvents.SidebarEvent[],
	friends: [] as SidebarFriend[],
	streams: [] as SidebarStream[],
	savedTournamentIds: [] as number[],
	incomingFriendRequestIds: [] as number[],
	scheduleNudge: false,
	teams: [] as SidebarMembership[],
	organizations: [] as SidebarMembership[],
};

export async function resolveSidebarData(user: AuthenticatedUser | undefined) {
	const userId = user?.id ?? null;

	if (!userId) {
		return { ...EMPTY_SIDEBAR_DATA, streams: await combinedStreamsCached() };
	}

	const ownEvents = await UserEvents.own(userId);
	const friendsWithActivity =
		await FriendRepository.findByUserIdWithActivity(userId);
	const incomingFriendRequestIds =
		await FriendRepository.findPendingReceivedRequestIds(userId);
	const scheduleNudge = await showScheduleNudge(user);
	const teams = await ownTeams(userId);
	const organizations = await ownOrganizations(userId);

	const events = UserEvents.flatten(ownEvents, { unbookedScrims: true }).slice(
		0,
		MAX_EVENTS_VISIBLE,
	);

	const friends = await resolveFriends({
		viewerId: userId,
		friendsWithActivity,
	});

	const savedTournamentIds = ownEvents.saved.map((event) => event.id);

	return {
		events,
		friends,
		streams: await combinedStreamsCached(),
		savedTournamentIds,
		incomingFriendRequestIds,
		scheduleNudge,
		teams,
		organizations,
	};
}

async function ownTeams(userId: number): Promise<SidebarMembership[]> {
	const teams = await TeamRepository.findAllByMemberUserId(userId);

	return teams.map((team) => ({
		key: `team-${team.id}`,
		name: team.name,
		url: teamPage(team.customUrl),
		logoUrl: team.logoUrl,
	}));
}

async function ownOrganizations(userId: number): Promise<SidebarMembership[]> {
	const organizations =
		await TournamentOrganizationRepository.findByUserId(userId);

	return organizations.map((organization) => ({
		key: `org-${organization.id}`,
		name: organization.name,
		url: tournamentOrganizationPage({ organizationSlug: organization.slug }),
		logoUrl: organization.logoUrl,
	}));
}

/** Prompt to report next week: on its last day, still empty, and not dismissed this week. */
async function showScheduleNudge(user: AuthenticatedUser | undefined) {
	if (!user) return false;

	const timezone = getViewerTimezone() ?? "UTC";
	const now = new Date();

	if (!Availability.isLastDayOfWeek(now, timezone)) return false;

	const weekStartsAt = Availability.weekStartsAt(now, timezone, 1);
	const dismissedAt = user.preferences?.scheduleNudgeDismissedWeekStartsAt;

	if (
		dismissedAt !== undefined &&
		Availability.isSameWeek(dismissedAt, weekStartsAt)
	) {
		return false;
	}

	return !(await AvailabilityRepository.hasReportedWeek({
		userId: user.id,
		weekStartsAt,
	}));
}

function combinedStreamsCached(): Promise<SidebarStream[]> {
	return cachified({
		key: COMBINED_STREAMS_KEY,
		cache,
		ttl: ttl(10 * 60 * 1000),
		async getFreshValue() {
			return combinedStreams();
		},
	});
}

async function combinedStreams(): Promise<SidebarStream[]> {
	const runningTournaments = await fetchRunningTournamentStreams();
	const tournamentStreams = getLiveTournamentStreams(runningTournaments);
	const sendouQEntries = await getSendouQSidebarStreams();
	const xRankRows = await LiveStreamRepository.findXRankStreams(
		Seasons.currentOrPrevious()!.nth,
	);
	const upcomingTournaments = await ShowcaseTournaments.upcomingTournaments();
	const externalStreams = await ExternalStreamRepository.findAllForSidebar();

	const seenStreamKeys = new Set(
		[
			...getLiveTournamentStreamAccounts(runningTournaments),
			...sendouQEntries.flatMap((e) => e.streamAccounts),
		].map(LiveStream.key),
	);

	const ranked: { stream: SidebarStream; score: number }[] = [];

	for (const externalStream of externalStreams) {
		ranked.push({
			stream: {
				id: `external-${externalStream.id}`,
				name: externalStream.name,
				imageUrl: externalStream.avatarUrl ?? BLANK_IMAGE_URL,
				url: externalStream.url,
				subtitle: "",
				startsAt: externalStream.startsAt,
				tier: null,
			},
			score: StreamRanking.EXTERNAL_STREAM_SCORE,
		});
	}

	for (const stream of tournamentStreams) {
		ranked.push({
			stream,
			score: StreamRanking.tournamentTierToScore(
				stream.tier,
				stream.membersPerTeam,
			),
		});
	}

	for (const stream of getUpcomingLeagueCastStreams(runningTournaments)) {
		ranked.push({
			stream,
			score: StreamRanking.upcomingTournamentTierToScore(
				stream.tier ?? WORST_TIER_NUMBER,
				stream.membersPerTeam,
			),
		});
	}

	for (const { sidebarStream, tier } of sendouQEntries) {
		const score = tier ? StreamRanking.sendouQTierToScore(tier) : 9;
		ranked.push({ stream: sidebarStream, score });
	}

	const xRankByStream = new Map<string, (typeof xRankRows)[number]>();
	for (const row of xRankRows) {
		const key = LiveStream.key(row);
		const existing = xRankByStream.get(key);
		if (!existing || (row.peakXp ?? 0) > (existing.peakXp ?? 0)) {
			xRankByStream.set(key, row);
		}
	}

	const xRankUserIds = new Set<number>();
	const xRankRowsMostViewedFirst = R.sortBy(
		[...xRankByStream.values()],
		[(row) => row.viewerCount, "desc"],
	);
	for (const row of xRankRowsMostViewedFirst) {
		if (Bans.isBanned(row.id)) continue;
		if (seenStreamKeys.has(LiveStream.key(row))) continue;
		if (xRankUserIds.has(row.id)) continue;
		xRankUserIds.add(row.id);

		const score = StreamRanking.xpToScore(row.peakXp ?? 0);
		if (score === null) continue;

		ranked.push({
			stream: {
				id: `xrank-${row.id}`,
				name: row.username,
				imageUrl: row.avatar ? avatarUrl(row.avatar, "sm") : BLANK_IMAGE_URL,
				url: LiveStream.url(row),
				subtitle: "",
				startsAt: databaseTimestampNow(),
				tier: null,
				peakXp: row.peakXp ?? undefined,
			},
			score,
		});
	}

	const nowTimestamp = databaseTimestampNow();
	const threeDaysFromNow = dateToDatabaseTimestamp(
		addDays(new Date(), UPCOMING_TOURNAMENT_WINDOW_DAYS),
	);
	for (const event of upcomingTournaments) {
		const effectiveTier = event.tier ?? event.tentativeTier;
		if (effectiveTier === null) continue;
		if (event.startsAt < nowTimestamp) continue;
		if (event.startsAt > threeDaysFromNow) continue;
		if (event.hidden) continue;

		const membersPerTeam = event.minMembersPerTeam ?? 4;

		ranked.push({
			stream: {
				id: `upcoming-${event.id}`,
				name: event.name,
				imageUrl: event.logoUrl ?? BLANK_IMAGE_URL,
				url: event.url,
				subtitle: "",
				startsAt: event.startsAt,
				tier: (event.tier as TournamentTierNumber) ?? null,
				membersPerTeam,
				tentativeTier: event.tentativeTier ?? undefined,
			},
			score: StreamRanking.upcomingTournamentTierToScore(
				effectiveTier,
				membersPerTeam,
			),
		});
	}

	return StreamRanking.rank(ranked, MAX_STREAMS_VISIBLE);
}

type FriendWithActivity = Awaited<
	ReturnType<typeof FriendRepository.findByUserIdWithActivity>
>[number];

async function resolveFriends({
	viewerId,
	friendsWithActivity,
}: {
	viewerId: number;
	friendsWithActivity: FriendWithActivity[];
}) {
	const uniqueFriends = R.uniqueBy(friendsWithActivity, (f) => f.id);
	const resolveActivity = await friendActivityResolver({
		viewerId,
		friendIds: uniqueFriends.map((friend) => friend.id),
	});

	return uniqueFriends.map((row) =>
		rowToSidebarFriend({ row, activity: resolveActivity(row) }),
	);
}

function rowToSidebarFriend({
	row,
	activity,
}: {
	row: FriendWithActivity;
	activity: FriendActivity;
}): SidebarFriend {
	return {
		id: row.id,
		name: row.username,
		avatar: row.avatar,
		url: userPage({ id: row.id, customUrl: row.customUrl }),
		subtitle: activity.subtitle ?? "",
		badge: activity.badge,
		activityType: activity.type,
		matchId: activity.matchId,
		tournamentId: activity.tournamentId,
		lobbyId: activity.lobbyId,
		stream: activity.stream,
		isFriend: row.friendshipId !== null,
		isPinned: Boolean(row.isPinned),
		presence: PresenceStore.statusOf(row.id),
	};
}
