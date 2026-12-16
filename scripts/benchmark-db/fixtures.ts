import { addWeeks, sub } from "date-fns";
import { sql } from "kysely";
import { db } from "~/db/sql";
import type { Tables } from "~/db/tables";
import * as Availability from "~/features/availability/core/Availability";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import type { ChatRoomType } from "~/features/chat/chat-types";
import type * as FeedRepository from "~/features/feed/FeedRepository.server";
import { FEED_EVENT_MAX_RETENTION_DAYS } from "~/features/feed/feed-constants";
import { LFG } from "~/features/lfg/lfg-constants";
import type { SkillTeamIdentifier } from "~/features/mmr/mmr-utils";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import {
	databaseTimestampNow,
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import { logger } from "~/utils/logger";

export interface Fixtures {
	heavyUser: { id: number; identifier: string } | null;
	userCustomUrl: string | null;
	friendCode: string | null;
	streamAccounts: { twitchNames: string[]; youtubeIds: string[] } | null;
	heavyBuildUserId: number | null;
	buildId: number | null;
	heavyWeaponSplId: MainWeaponId | null;
	sq: { userId: number; season: number } | null;
	skillBatch: {
		season: number;
		userIds: number[];
		identifiers: SkillTeamIdentifier[];
	} | null;
	heavyGroupMatchId: number | null;
	heavyGroupIds: [number, number] | null;
	heavyStageModeCombo: { stageId: StageId; mode: ModeShort } | null;
	heavyTournamentId: number | null;
	/** Tournament with the most matches. Unlike `heavyTournamentId` (most teams) this one is guaranteed to have brackets. */
	heaviestBracketTournamentId: number | null;
	/** Finalized tournament with the most persisted results. */
	heavyResultsTournamentId: number | null;
	heavyTournamentMatchId: number | null;
	tournamentMatchGameResultId: number | null;
	/** Newest proposal of the match with the most schedule proposals. */
	scheduleProposal: { id: number; matchId: number } | null;
	heavyTournamentTeamId: number | null;
	/** Ids of every match `heavyTournamentTeamId` played. */
	heavyTournamentTeamMatchIds: number[] | null;
	tournamentTeamPair: [number, number] | null;
	tournamentTeamInviteCode: string | null;
	recentTournamentIds: number[] | null;
	heavyTeam: { id: number; customUrl: string; memberUserId: number } | null;
	heavyCalendarEventId: number | null;
	/** Chat room with the most messages. Null when the DB has no chat data. */
	heavyChatRoomId: number | null;
	/** Newest chat message. Null when the DB has no chat data. */
	heavyChatMessageId: number | null;
	/** The two users the chat room list is heaviest for; the open-room lookup and the fan-out over the result peak on different ones. */
	heavyChatUsers: {
		/** In the most open rooms, so the room list fans out the widest. */
		busiest: { id: number; openRoomIds: number[] };
		/** The most membership rows, which is what the open-room lookup walks. */
		mostConnectedId: number;
	} | null;
	/** Open rooms per type, as many as one resolve pass batches. Types with no open room are left out. */
	openChatRoomIdsByType: Partial<Record<ChatRoomType, number[]>> | null;
	resultsEventId: number | null;
	calendarAuthorId: number | null;
	calendarWindow: { startTime: Date; endTime: Date } | null;
	scrimWindow: { startTime: Date; endTime: Date } | null;
	/** The horizon availability reads cover: the current week's start, and the current-plus-next week as a range. */
	availabilityWindow: {
		weekStartsAt: number;
		startsAt: number;
		endsAt: number;
	} | null;
	teamEventId: number | null;
	heavyScrimPostId: number | null;
	scrimUserIds: number[] | null;
	heavyOrg: {
		id: number;
		slug: string;
		memberUserId: number;
		seriesSubstring: string;
		eventMonth: number;
		eventYear: number;
		windowStart: number;
		windowEnd: number;
	} | null;
	plusVoting: { month: number; year: number; voterId: number } | null;
	plusSuggestionMonthYear: { month: number; year: number } | null;
	plusTierOneUser: { id: number; plusTier: number } | null;
	heavyFriendPair: { userId: number; otherUserId: number } | null;
	friendRequest: { id: number; receiverId: number } | null;
	heavyBadgeId: number | null;
	/** The helpdesk post with the longest message. */
	helpdeskPostId: number | null;
	/** The site helpdesk's earliest resolved post, the most posts listed before it on the Resolved tab. */
	resolvedSiteHelpdeskPost: {
		id: number;
		tournamentId: number | null;
		category: Tables["HelpdeskPost"]["category"];
		resolvedAt: number;
	} | null;
	badgeOwnerUserId: number | null;
	badgeAuthorId: number | null;
	badgeManagerUserId: number | null;
	trophy: {
		heavyTrophyId: number;
		ownerUserId: number;
		wins: { trophyId: number; userId: number };
	} | null;
	trophyCreatorId: number | null;
	manyUserIds: number[] | null;
	manyTournamentTeamIds: number[] | null;
	notification: { userId: number; type: Tables["Notification"]["type"] } | null;
	heavyAssociation: {
		id: number;
		memberUserId: number;
		inviteCode: string;
	} | null;
	lfgAuthorId: number | null;
	/** The lobby with the most sets, its latest set and a player of it */
	heavyLobby: {
		id: number;
		setId: number;
		userId: number;
		atMs: number;
		sinceTimestamp: number;
	} | null;
	/** The map the benchmark's actor (`heavyUser`) has the most map note tabs of. */
	heavyMapNoteStageId: StageId | null;
	lfgPostId: number | null;
	lfgTournament: { tournamentId: number; teamId: number } | null;
	auditTournamentId: number | null;
	xrank: {
		userId: number;
		playerId: number;
		mode: ModeShort;
		region: Tables["XRankPlacement"]["region"];
		month: number;
		year: number;
	} | null;
	heavyArtUserId: number | null;
	heavyArtTagId: number | null;
	heavyArtId: number | null;
	imageSubmitterId: number | null;
	imageId: number | null;
	vod: { userId: number; videoId: number } | null;
	apiTokenUserId: number | null;
	discordTokenUserId: number | null;
	logInLinkCode: string | null;
	modNoteId: number | null;
	/** The user with the most ban log entries. */
	banLoggedUserId: number | null;
	scannerIngest: {
		povUserId: number;
		tournamentId: number;
		atMs: number;
		sinceTimestamp: number;
	} | null;
	scannerIngestSendouq: {
		userId: number;
		atMs: number;
		sinceTimestamp: number;
	} | null;
	castedTournamentId: number | null;
	/** The feed test page's "now": shortly after the latest SendouQ match, so the feed's look-back windows have data. */
	feedNow: number | null;
	/** The latest season with SendouQ sets and its most active player, the feed's current season. */
	feedSq: { userId: number; season: number } | null;
	/** Most SendouQ teammate rows. */
	topTeammatesUserId: number | null;
	/** The users with the most feed events, as many as a viewer's friends and teammates. */
	feedEventUserIds: number[] | null;
	/** Row id the tournament feed indexer starts from when indexing the whole retention window. */
	feedIndexerTournamentResultRowId: number | null;
	/** Teams with the most current members. */
	manyTeamIds: number[] | null;
	/** Leaderboard series of the organization with the most events. */
	heavySeries: { organizationId: number; substringMatches: string[] } | null;
	scannedMatchId: number | null;
	siteTotalCounts: Record<FeedRepository.SiteTotal, number> | null;
	/** Posts with the most comments, the heaviest first. Null until users have commented. */
	feedCommentItemIds: string[] | null;
	/** Posts with the most reactions. Null until users have reacted. */
	feedReactionItemIds: string[] | null;
	/** Newest overlay broadcast and the chat rooms of the newest broadcasts. */
	broadcast: {
		tournamentId: number;
		channel: Pick<Tables["TournamentBroadcast"], "platform" | "account">;
		chatRoomIds: number[];
	} | null;
	/** Newest user OBS URL, one pointed at a broadcast first. */
	broadcastProgram: {
		programKey: string;
		userId: number;
		/** Tournament of the broadcast it shows. */
		tournamentId: number | null;
	} | null;
	/** Matches of the tournament with the most matches. */
	manyTournamentMatchIds: number[] | null;
	/** Token of the newest personal calendar feed. */
	calendarFeedToken: string | null;
}

/**
 * Resolves worst-case benchmark arguments by sampling the heaviest rows (user with most
 * results, tournament with most teams...). Fields resolve to null when the source table is empty, skipping their cases.
 */
export async function resolveFixtures(): Promise<Fixtures> {
	const heavyUser = await resolveHeavyUser();
	const heavyTournamentId = await resolveHeavyTournamentId();
	const heavyGroupMatchId = await resolveHeavyGroupMatchId();
	const heavyScrimPostId = await resolveHeavyScrimPostId();
	const feedNow = await resolveFeedNow();
	const heavyTournamentTeamId =
		await resolveHeavyTournamentTeamId(heavyTournamentId);

	const fixtures: Fixtures = {
		heavyUser,
		userCustomUrl: await resolveUserCustomUrl(),
		friendCode: await resolveFriendCode(),
		streamAccounts: await resolveStreamAccounts(),
		heavyBuildUserId: await resolveHeavyBuildUserId(),
		buildId: await resolveBuildId(),
		heavyWeaponSplId: await resolveHeavyWeaponSplId(),
		sq: await resolveSq(),
		skillBatch: await resolveSkillBatch(),
		heavyGroupMatchId,
		heavyGroupIds: await resolveHeavyGroupIds(heavyGroupMatchId),
		heavyStageModeCombo: await resolveHeavyStageModeCombo(),
		heavyTournamentId,
		heaviestBracketTournamentId: await resolveHeaviestBracketTournamentId(),
		heavyResultsTournamentId: await resolveHeavyResultsTournamentId(),
		heavyTournamentMatchId: await resolveHeavyTournamentMatchId(),
		tournamentMatchGameResultId: await resolveTournamentMatchGameResultId(),
		scheduleProposal: await resolveScheduleProposal(),
		heavyTournamentTeamId,
		heavyTournamentTeamMatchIds: await resolveHeavyTournamentTeamMatchIds(
			heavyTournamentTeamId,
		),
		tournamentTeamPair: await resolveTournamentTeamPair(heavyTournamentId),
		tournamentTeamInviteCode:
			await resolveTournamentTeamInviteCode(heavyTournamentId),
		recentTournamentIds: await resolveRecentTournamentIds(),
		heavyTeam: await resolveHeavyTeam(),
		heavyCalendarEventId: await resolveHeavyCalendarEventId(),
		heavyChatRoomId: await resolveHeavyChatRoomId(),
		heavyChatMessageId: await resolveHeavyChatMessageId(),
		heavyChatUsers: await resolveHeavyChatUsers(),
		openChatRoomIdsByType: await resolveOpenChatRoomIdsByType(),
		resultsEventId: await resolveResultsEventId(),
		calendarAuthorId: await resolveCalendarAuthorId(),
		calendarWindow: await resolveCalendarWindow(),
		scrimWindow: await resolveScrimWindow(),
		availabilityWindow: resolveAvailabilityWindow(),
		teamEventId: await resolveTeamEventId(),
		heavyScrimPostId,
		scrimUserIds: await resolveScrimUserIds(heavyScrimPostId, heavyUser),
		heavyOrg: await resolveHeavyOrg(),
		plusVoting: await resolvePlusVoting(),
		plusSuggestionMonthYear: await resolvePlusSuggestionMonthYear(),
		plusTierOneUser: await resolvePlusTierOneUser(),
		heavyFriendPair: await resolveHeavyFriendPair(),
		friendRequest: await resolveFriendRequest(),
		heavyBadgeId: await resolveHeavyBadgeId(),
		helpdeskPostId: await resolveHelpdeskPostId(),
		resolvedSiteHelpdeskPost: await resolveResolvedSiteHelpdeskPost(),
		badgeOwnerUserId: await resolveBadgeOwnerUserId(),
		badgeAuthorId: await resolveBadgeAuthorId(),
		badgeManagerUserId: await resolveBadgeManagerUserId(),
		trophy: await resolveTrophy(),
		trophyCreatorId: await resolveTrophyCreatorId(),
		manyUserIds: await resolveManyUserIds(heavyTournamentId),
		manyTournamentTeamIds:
			await resolveManyTournamentTeamIds(heavyTournamentId),
		notification: await resolveNotification(),
		heavyAssociation: await resolveHeavyAssociation(),
		lfgAuthorId: await resolveLfgAuthorId(),
		heavyLobby: await resolveHeavyLobby(),
		heavyMapNoteStageId: await resolveHeavyMapNoteStageId(heavyUser),
		lfgPostId: await resolveLfgPostId(),
		lfgTournament: await resolveLfgTournament(),
		auditTournamentId: (await resolveAuditTournamentId()) ?? heavyTournamentId,
		xrank: await resolveXRank(),
		heavyArtUserId: await resolveHeavyArtUserId(),
		heavyArtTagId: await resolveHeavyArtTagId(),
		heavyArtId: await resolveHeavyArtId(),
		imageSubmitterId: await resolveImageSubmitterId(),
		imageId: await resolveImageId(),
		vod: await resolveVod(),
		apiTokenUserId: await resolveApiTokenUserId(),
		discordTokenUserId: await resolveDiscordTokenUserId(),
		logInLinkCode: await resolveLogInLinkCode(),
		modNoteId: await resolveModNoteId(),
		banLoggedUserId: await resolveBanLoggedUserId(),
		scannerIngest: await resolveScannerIngest(),
		scannerIngestSendouq: await resolveScannerIngestSendouq(),
		castedTournamentId: await resolveCastedTournamentId(),
		feedNow,
		feedSq: await resolveFeedSq(),
		topTeammatesUserId: await resolveTopTeammatesUserId(),
		feedEventUserIds: await resolveFeedEventUserIds(),
		feedIndexerTournamentResultRowId:
			await resolveFeedIndexerTournamentResultRowId(feedNow),
		manyTeamIds: await resolveManyTeamIds(),
		heavySeries: await resolveHeavySeries(),
		scannedMatchId: await resolveScannedMatchId(),
		siteTotalCounts: await resolveSiteTotalCounts(),
		feedCommentItemIds: await resolveFeedCommentItemIds(),
		feedReactionItemIds: await resolveFeedReactionItemIds(),
		broadcast: await resolveBroadcast(),
		broadcastProgram: await resolveBroadcastProgram(),
		manyTournamentMatchIds: await resolveManyTournamentMatchIds(),
		calendarFeedToken: await resolveCalendarFeedToken(),
	};

	const nullFixtures = Object.entries(fixtures)
		.filter(([, value]) => value === null)
		.map(([key]) => key);
	if (nullFixtures.length > 0) {
		logger.warn(
			`Fixtures resolved to null (dependent cases skipped): ${nullFixtures.join(", ")}`,
		);
	}

	return fixtures;
}

async function resolveHeavyUser() {
	const row = await db
		.selectFrom("TournamentResult")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (row) return { id: row.userId, identifier: String(row.userId) };

	const fallback = await db
		.selectFrom("User")
		.select("id")
		.orderBy("id", "asc")
		.limit(1)
		.executeTakeFirst();
	if (!fallback) return null;

	return { id: fallback.id, identifier: String(fallback.id) };
}

async function resolveUserCustomUrl() {
	const row = await db
		.selectFrom("User")
		.select("customUrl")
		.where("customUrl", "is not", null)
		.orderBy("id", "asc")
		.limit(1)
		.executeTakeFirst();

	return row?.customUrl ?? null;
}

async function resolveFriendCode() {
	const row = await db
		.selectFrom("UserFriendCode")
		.select("friendCode")
		.limit(1)
		.executeTakeFirst();

	return row?.friendCode ?? null;
}

async function resolveStreamAccounts() {
	const rows = await db
		.selectFrom("User")
		.select(["twitch", "youtubeId"])
		.where((eb) =>
			eb.or([eb("twitch", "is not", null), eb("youtubeId", "is not", null)]),
		)
		.limit(40)
		.execute();
	const twitchNames = rows.flatMap((row) => (row.twitch ? [row.twitch] : []));
	const youtubeIds = rows.flatMap((row) =>
		row.youtubeId ? [row.youtubeId] : [],
	);

	return twitchNames.length > 0 || youtubeIds.length > 0
		? { twitchNames, youtubeIds }
		: null;
}

async function resolveHeavyBuildUserId() {
	const row = await db
		.selectFrom("Build")
		.select(({ fn }) => ["ownerId", fn.countAll<number>().as("count")])
		.groupBy("ownerId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.ownerId ?? null;
}

async function resolveBuildId() {
	const row = await db
		.selectFrom("Build")
		.select("id")
		.orderBy("id", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveHeavyWeaponSplId() {
	const row = await db
		.selectFrom("BuildWeapon")
		.select(({ fn }) => [
			"canonicalWeaponSplId",
			fn.countAll<number>().as("count"),
		])
		.groupBy("canonicalWeaponSplId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.canonicalWeaponSplId ?? null;
}

async function resolveSq() {
	const seasonRow = await db
		.selectFrom("Skill")
		.select(({ fn }) => ["season", fn.countAll<number>().as("count")])
		.groupBy("season")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!seasonRow) return null;

	const userRow = await db
		.selectFrom("GroupMember")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!userRow) return null;

	return { userId: userRow.userId, season: seasonRow.season };
}

/**
 * Batch sizes a big tournament's finalization asks for: every player of the event and
 * every roster that appeared on a map (several per set, hence far more than teams).
 */
const SKILL_BATCH_USERS = 300;
const SKILL_BATCH_IDENTIFIERS = 500;

async function resolveSkillBatch() {
	const seasonRow = await db
		.selectFrom("Skill")
		.select(({ fn }) => ["season", fn.countAll<number>().as("count")])
		.groupBy("season")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!seasonRow) return null;

	const userRows = await db
		.selectFrom("Skill")
		.select("userId")
		.distinct()
		.where("season", "=", seasonRow.season)
		.where("userId", "is not", null)
		.limit(SKILL_BATCH_USERS)
		.execute();

	const identifierRows = await db
		.selectFrom("Skill")
		.select("identifier")
		.distinct()
		.where("season", "=", seasonRow.season)
		.where("identifier", "is not", null)
		.limit(SKILL_BATCH_IDENTIFIERS)
		.execute();

	return {
		season: seasonRow.season,
		userIds: userRows.map((row) => row.userId as number),
		identifiers: identifierRows.map(
			(row) => row.identifier as SkillTeamIdentifier,
		),
	};
}

async function resolveHeavyGroupMatchId() {
	const row = await db
		.selectFrom("GroupMatchMap")
		.select(({ fn }) => ["matchId", fn.countAll<number>().as("count")])
		.groupBy("matchId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.matchId ?? null;
}

async function resolveHeavyGroupIds(
	heavyGroupMatchId: number | null,
): Promise<[number, number] | null> {
	if (heavyGroupMatchId === null) return null;

	const row = await db
		.selectFrom("GroupMatch")
		.select(["alphaGroupId", "bravoGroupId"])
		.where("id", "=", heavyGroupMatchId)
		.executeTakeFirst();
	if (!row) return null;

	return [row.alphaGroupId, row.bravoGroupId];
}

async function resolveHeavyStageModeCombo() {
	const row = await db
		.selectFrom("GroupMatchMap")
		.select(({ fn }) => ["stageId", "mode", fn.countAll<number>().as("count")])
		.groupBy(["stageId", "mode"])
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	return { stageId: row.stageId, mode: row.mode };
}

async function resolveHeavyTournamentId() {
	const row = await db
		.selectFrom("TournamentTeam")
		.select(({ fn }) => ["tournamentId", fn.countAll<number>().as("count")])
		.groupBy("tournamentId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.tournamentId ?? null;
}

async function resolveHeaviestBracketTournamentId() {
	const row = await db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select(({ fn }) => [
			"TournamentStage.tournamentId",
			fn.countAll<number>().as("count"),
		])
		.groupBy("TournamentStage.tournamentId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.tournamentId ?? null;
}

async function resolveHeavyResultsTournamentId() {
	const row = await db
		.selectFrom("TournamentResult")
		.select(({ fn }) => ["tournamentId", fn.countAll<number>().as("count")])
		.groupBy("tournamentId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.tournamentId ?? null;
}

async function resolveHeavyTournamentMatchId() {
	const row = await db
		.selectFrom("TournamentMatchGameResult")
		.select(({ fn }) => ["matchId", fn.countAll<number>().as("count")])
		.groupBy("matchId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.matchId ?? null;
}

async function resolveTournamentMatchGameResultId() {
	const row = await db
		.selectFrom("TournamentMatchGameResult")
		.select("id")
		.orderBy("id", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveScheduleProposal() {
	const row = await db
		.selectFrom("TournamentMatchScheduleProposal")
		.select(({ fn }) => [
			"matchId",
			fn.max("id").as("id"),
			fn.countAll<number>().as("count"),
		])
		.groupBy("matchId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	return { id: row.id, matchId: row.matchId };
}

async function resolveHeavyTournamentTeamId(heavyTournamentId: number | null) {
	if (heavyTournamentId === null) return null;

	const row = await db
		.selectFrom("TournamentTeamMember")
		.innerJoin(
			"TournamentTeam",
			"TournamentTeam.id",
			"TournamentTeamMember.tournamentTeamId",
		)
		.select(({ fn }) => [
			"TournamentTeamMember.tournamentTeamId",
			fn.countAll<number>().as("count"),
		])
		.where("TournamentTeam.tournamentId", "=", heavyTournamentId)
		.groupBy("TournamentTeamMember.tournamentTeamId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.tournamentTeamId ?? null;
}

async function resolveHeavyTournamentTeamMatchIds(
	heavyTournamentTeamId: number | null,
) {
	if (heavyTournamentTeamId === null) return null;

	const sets = await TournamentMatchRepository.findByTournamentTeamId(
		heavyTournamentTeamId,
	);
	if (sets.length === 0) return null;

	return sets.map((set) => set.tournamentMatchId);
}

async function resolveTournamentTeamPair(
	heavyTournamentId: number | null,
): Promise<[number, number] | null> {
	if (heavyTournamentId === null) return null;

	const rows = await db
		.selectFrom("TournamentTeam")
		.select("id")
		.where("tournamentId", "=", heavyTournamentId)
		.orderBy("id", "asc")
		.limit(2)
		.execute();
	if (rows.length < 2) return null;

	return [rows[0].id, rows[1].id];
}

async function resolveTournamentTeamInviteCode(
	heavyTournamentId: number | null,
) {
	if (heavyTournamentId === null) return null;

	const row = await db
		.selectFrom("TournamentTeam")
		.select("inviteCode")
		.where("tournamentId", "=", heavyTournamentId)
		.limit(1)
		.executeTakeFirst();

	return row?.inviteCode ?? null;
}

async function resolveRecentTournamentIds() {
	const rows = await db
		.selectFrom("TournamentTeam")
		.select(({ fn }) => ["tournamentId", fn.countAll<number>().as("count")])
		.groupBy("tournamentId")
		.orderBy("count", "desc")
		.limit(10)
		.execute();

	return rows.length > 0 ? rows.map((row) => row.tournamentId) : null;
}

async function resolveHeavyTeam() {
	const row = await db
		.selectFrom("TeamMemberWithSecondary")
		.innerJoin("Team", "Team.id", "TeamMemberWithSecondary.teamId")
		.select(({ fn }) => [
			"Team.id",
			"Team.customUrl",
			fn.countAll<number>().as("count"),
		])
		.groupBy("Team.id")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	const member = await db
		.selectFrom("TeamMemberWithSecondary")
		.select("userId")
		.where("teamId", "=", row.id)
		.limit(1)
		.executeTakeFirst();
	if (!member) return null;

	return { id: row.id, customUrl: row.customUrl, memberUserId: member.userId };
}

async function resolveHeavyCalendarEventId() {
	const row = await db
		.selectFrom("CalendarEventDate")
		.select(({ fn }) => ["eventId", fn.countAll<number>().as("count")])
		.groupBy("eventId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.eventId ?? null;
}

async function resolveResultsEventId() {
	const row = await db
		.selectFrom("CalendarEventResultTeam")
		.select(({ fn }) => ["eventId", fn.countAll<number>().as("count")])
		.groupBy("eventId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.eventId ?? null;
}

async function resolveCalendarAuthorId() {
	const row = await db
		.selectFrom("CalendarEvent")
		.select(({ fn }) => ["authorId", fn.countAll<number>().as("count")])
		.groupBy("authorId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.authorId ?? null;
}

async function resolveHeavyChatRoomId() {
	const row = await db
		.selectFrom("ChatMessage")
		.select(({ fn }) => ["roomId", fn.countAll<number>().as("count")])
		.groupBy("roomId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.roomId ?? null;
}

/** As many rooms of one type as a single resolve pass batches together. */
const CHAT_ROOM_BATCH_SIZE = 25;

/**
 * The two users the open-room lookup is worst for. Tournament match rooms are
 * left out of the search: their participants hang off the JSON opponent ids,
 * which no index covers, so counting them would mean a scan per open room.
 */
async function resolveHeavyChatUsers() {
	const openRooms = () =>
		db
			.selectFrom("ChatRoom")
			.where("ChatRoom.closedAt", "is", null)
			.where("ChatRoom.expiresAt", ">", databaseTimestampNow());

	const participations = [
		await openRooms()
			.innerJoin("Group", "Group.chatRoomId", "ChatRoom.id")
			.innerJoin("GroupMember", "GroupMember.groupId", "Group.id")
			.select("GroupMember.userId")
			.execute(),
		await openRooms()
			.innerJoin("GroupMatch", "GroupMatch.chatRoomId", "ChatRoom.id")
			.innerJoin("GroupMember", (join) =>
				join.on((eb) =>
					eb.or([
						eb("GroupMember.groupId", "=", eb.ref("GroupMatch.alphaGroupId")),
						eb("GroupMember.groupId", "=", eb.ref("GroupMatch.bravoGroupId")),
					]),
				),
			)
			.select("GroupMember.userId")
			.execute(),
		await openRooms()
			.innerJoin("TournamentTeam", "TournamentTeam.chatRoomId", "ChatRoom.id")
			.innerJoin(
				"TournamentTeamMember",
				"TournamentTeamMember.tournamentTeamId",
				"TournamentTeam.id",
			)
			.select("TournamentTeamMember.userId")
			.execute(),
		await openRooms()
			.innerJoin("ScrimPost", "ScrimPost.chatRoomId", "ChatRoom.id")
			.innerJoin("ScrimPostUser", "ScrimPostUser.scrimPostId", "ScrimPost.id")
			.select("ScrimPostUser.userId")
			.execute(),
	];

	const roomCountByUserId = new Map<number, number>();
	for (const row of participations.flat()) {
		roomCountByUserId.set(
			row.userId,
			(roomCountByUserId.get(row.userId) ?? 0) + 1,
		);
	}

	let busiestUserId: number | null = null;
	let busiestCount = 0;
	for (const [userId, count] of roomCountByUserId) {
		if (count > busiestCount) {
			busiestUserId = userId;
			busiestCount = count;
		}
	}
	if (busiestUserId === null) return null;

	const openRoomIds =
		await ChatRepository.findAllOpenRoomIdsByUserId(busiestUserId);
	if (openRoomIds.length === 0) return null;

	const mostConnectedId = await resolveMostConnectedUserId();
	if (mostConnectedId === null) return null;

	return { busiest: { id: busiestUserId, openRoomIds }, mostConnectedId };
}

/** The longest membership history the open-room lookup has to walk, open rooms or not. */
async function resolveMostConnectedUserId() {
	const memberships = [
		await db.selectFrom("GroupMember").select("GroupMember.userId").execute(),
		await db
			.selectFrom("TournamentTeamMember")
			.select("TournamentTeamMember.userId")
			.execute(),
		await db
			.selectFrom("ScrimPostUser")
			.select("ScrimPostUser.userId")
			.execute(),
	];

	const countByUserId = new Map<number, number>();
	for (const row of memberships.flat()) {
		countByUserId.set(row.userId, (countByUserId.get(row.userId) ?? 0) + 1);
	}

	let mostConnectedId: number | null = null;
	let mostConnectedCount = 0;
	for (const [userId, count] of countByUserId) {
		if (count > mostConnectedCount) {
			mostConnectedId = userId;
			mostConnectedCount = count;
		}
	}

	return mostConnectedId;
}

async function resolveOpenChatRoomIdsByType() {
	const rows = await db
		.selectFrom("ChatRoom")
		.select(["ChatRoom.id", "ChatRoom.type"])
		.where("ChatRoom.closedAt", "is", null)
		.where("ChatRoom.expiresAt", ">", databaseTimestampNow())
		.execute();
	if (rows.length === 0) return null;

	const idsByType: Partial<Record<ChatRoomType, number[]>> = {};
	for (const row of rows) {
		const ids = idsByType[row.type] ?? [];
		if (ids.length < CHAT_ROOM_BATCH_SIZE) ids.push(row.id);
		idsByType[row.type] = ids;
	}

	return idsByType;
}

async function resolveManyTournamentTeamIds(heavyTournamentId: number | null) {
	if (heavyTournamentId === null) return null;

	const rows = await db
		.selectFrom("TournamentTeam")
		.select("id")
		.where("tournamentId", "=", heavyTournamentId)
		.limit(64)
		.execute();

	return rows.length > 0 ? rows.map((row) => row.id) : null;
}

async function resolveHeavyChatMessageId() {
	const row = await db
		.selectFrom("ChatMessage")
		.select(({ fn }) => fn.max("ChatMessage.id").as("id"))
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveCalendarWindow() {
	const row = await db
		.selectFrom("CalendarEventDate")
		.select(({ fn }) => fn.max("startsAt").as("maxStartTime"))
		.executeTakeFirst();
	if (typeof row?.maxStartTime !== "number") return null;

	const endTime = databaseTimestampToDate(row.maxStartTime);

	return { startTime: sub(endTime, { days: 7 }), endTime };
}

async function resolveScrimWindow() {
	const row = await db
		.selectFrom("ScrimPost")
		.select(({ fn }) => fn.max("startsAt").as("maxAt"))
		.executeTakeFirst();
	if (typeof row?.maxAt !== "number") return null;

	const endTime = databaseTimestampToDate(row.maxAt);

	return { startTime: sub(endTime, { days: 14 }), endTime };
}

async function resolveHeavyScrimPostId() {
	const row = await db
		.selectFrom("ScrimPostRequest")
		.select(({ fn }) => ["scrimPostId", fn.countAll<number>().as("count")])
		.groupBy("scrimPostId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (row) return row.scrimPostId;

	const fallback = await db
		.selectFrom("ScrimPost")
		.select("id")
		.orderBy("id", "desc")
		.limit(1)
		.executeTakeFirst();

	return fallback?.id ?? null;
}

async function resolveScrimUserIds(
	heavyScrimPostId: number | null,
	heavyUser: { id: number } | null,
) {
	if (heavyScrimPostId !== null) {
		const rows = await db
			.selectFrom("ScrimPostUser")
			.select("userId")
			.where("scrimPostId", "=", heavyScrimPostId)
			.execute();
		if (rows.length > 0) return rows.map((row) => row.userId);
	}

	return heavyUser ? [heavyUser.id] : null;
}

async function resolveHeavyOrg() {
	const orgRow = await db
		.selectFrom("CalendarEvent")
		.innerJoin(
			"TournamentOrganization",
			"TournamentOrganization.id",
			"CalendarEvent.organizationId",
		)
		.select(({ fn }) => [
			"TournamentOrganization.id",
			"TournamentOrganization.slug",
			fn.countAll<number>().as("count"),
		])
		.groupBy("TournamentOrganization.id")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!orgRow) return null;

	const member = await db
		.selectFrom("TournamentOrganizationMember")
		.select("userId")
		.where("organizationId", "=", orgRow.id)
		.limit(1)
		.executeTakeFirst();
	if (!member) return null;

	const latestEvent = await db
		.selectFrom("CalendarEvent")
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.select(["CalendarEvent.name", "CalendarEventDate.startsAt"])
		.where("CalendarEvent.organizationId", "=", orgRow.id)
		.orderBy("CalendarEventDate.startsAt", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!latestEvent) return null;

	const latestEventDate = databaseTimestampToDate(latestEvent.startsAt);
	const windowStart = latestEvent.startsAt - 90 * 24 * 60 * 60;

	return {
		id: orgRow.id,
		slug: orgRow.slug,
		memberUserId: member.userId,
		seriesSubstring: latestEvent.name.slice(0, 10),
		eventMonth: latestEventDate.getUTCMonth(),
		eventYear: latestEventDate.getUTCFullYear(),
		windowStart,
		windowEnd: latestEvent.startsAt,
	};
}

async function resolvePlusVoting() {
	const row = await db
		.selectFrom("PlusVote")
		.select(["month", "year", "authorId"])
		.orderBy("year", "desc")
		.orderBy("month", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	return { month: row.month, year: row.year, voterId: row.authorId };
}

async function resolvePlusSuggestionMonthYear() {
	const row = await db
		.selectFrom("PlusSuggestion")
		.select(["month", "year"])
		.orderBy("year", "desc")
		.orderBy("month", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	return { month: row.month, year: row.year };
}

async function resolvePlusTierOneUser() {
	const row = await db
		.selectFrom("PlusTier")
		.select("userId")
		.where("tier", "=", 1)
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	return { id: row.userId, plusTier: 1 };
}

async function resolveHeavyFriendPair() {
	const row = await db
		.selectFrom("Friendship")
		.select(({ fn }) => ["userOneId", fn.countAll<number>().as("count")])
		.groupBy("userOneId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	const counterpart = await db
		.selectFrom("Friendship")
		.select("userTwoId")
		.where("userOneId", "=", row.userOneId)
		.limit(1)
		.executeTakeFirst();
	if (!counterpart) return null;

	return { userId: row.userOneId, otherUserId: counterpart.userTwoId };
}

async function resolveFriendRequest() {
	const row = await db
		.selectFrom("FriendRequest")
		.select(["id", "receiverId"])
		.limit(1)
		.executeTakeFirst();

	return row ?? null;
}

async function resolveHeavyBadgeId() {
	const row = await db
		.selectFrom("BadgeOwner")
		.select(({ fn }) => ["badgeId", fn.countAll<number>().as("count")])
		.groupBy("badgeId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.badgeId ?? null;
}

async function resolveHelpdeskPostId() {
	const row = await db
		.selectFrom("HelpdeskPost")
		.select("id")
		.orderBy((eb) => eb.fn("length", ["HelpdeskPost.message"]), "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveResolvedSiteHelpdeskPost() {
	const row = await db
		.selectFrom("HelpdeskPost")
		.select([
			"HelpdeskPost.id",
			"HelpdeskPost.tournamentId",
			"HelpdeskPost.category",
			"HelpdeskPost.resolvedAt",
		])
		.where("HelpdeskPost.tournamentId", "is", null)
		.where("HelpdeskPost.resolvedAt", "is not", null)
		.orderBy("HelpdeskPost.resolvedAt", "asc")
		.limit(1)
		.executeTakeFirst();

	return row?.resolvedAt ? { ...row, resolvedAt: row.resolvedAt } : null;
}

async function resolveBadgeOwnerUserId() {
	const row = await db
		.selectFrom("BadgeOwner")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.userId ?? null;
}

async function resolveBadgeAuthorId() {
	const row = await db
		.selectFrom("Badge")
		.select("authorId")
		.where("authorId", "is not", null)
		.limit(1)
		.executeTakeFirst();

	return row?.authorId ?? null;
}

async function resolveBadgeManagerUserId() {
	const row = await db
		.selectFrom("BadgeManager")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.userId ?? null;
}

async function resolveTrophy() {
	const heavyTrophyRow = await db
		.selectFrom("TrophyOwner")
		.select(({ fn }) => ["trophyId", fn.countAll<number>().as("count")])
		.groupBy("trophyId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!heavyTrophyRow) return null;

	const ownerRow = await db
		.selectFrom("TrophyOwner")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!ownerRow) return null;

	const winsRow = await db
		.selectFrom("TrophyOwner")
		.select(({ fn }) => [
			"trophyId",
			"userId",
			fn.countAll<number>().as("count"),
		])
		.groupBy(["trophyId", "userId"])
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!winsRow) return null;

	return {
		heavyTrophyId: heavyTrophyRow.trophyId,
		ownerUserId: ownerRow.userId,
		wins: { trophyId: winsRow.trophyId, userId: winsRow.userId },
	};
}

async function resolveTrophyCreatorId() {
	const row = await db
		.selectFrom("Trophy")
		.select(({ fn }) => ["creatorId", fn.countAll<number>().as("count")])
		.where("creatorId", "is not", null)
		.groupBy("creatorId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.creatorId ?? null;
}

async function resolveManyUserIds(heavyTournamentId: number | null) {
	if (heavyTournamentId !== null) {
		const rows = await db
			.selectFrom("TournamentTeamMember")
			.innerJoin(
				"TournamentTeam",
				"TournamentTeam.id",
				"TournamentTeamMember.tournamentTeamId",
			)
			.select("TournamentTeamMember.userId")
			.where("TournamentTeam.tournamentId", "=", heavyTournamentId)
			.limit(25)
			.execute();
		if (rows.length > 0) return rows.map((row) => row.userId);
	}

	const fallback = await db
		.selectFrom("User")
		.select("id")
		.orderBy("id", "asc")
		.limit(25)
		.execute();

	return fallback.length > 0 ? fallback.map((row) => row.id) : null;
}

async function resolveNotification() {
	const userRow = await db
		.selectFrom("NotificationUser")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!userRow) return null;

	const typeRow = await db
		.selectFrom("Notification")
		.select(({ fn }) => ["type", fn.countAll<number>().as("count")])
		.groupBy("type")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!typeRow) return null;

	return { userId: userRow.userId, type: typeRow.type };
}

async function resolveHeavyAssociation() {
	const row = await db
		.selectFrom("AssociationMember")
		.innerJoin(
			"Association",
			"Association.id",
			"AssociationMember.associationId",
		)
		.select(({ fn }) => [
			"Association.id",
			"Association.inviteCode",
			fn.countAll<number>().as("count"),
		])
		.groupBy("Association.id")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	const member = await db
		.selectFrom("AssociationMember")
		.select("userId")
		.where("associationId", "=", row.id)
		.limit(1)
		.executeTakeFirst();
	if (!member) return null;

	return {
		id: row.id,
		memberUserId: member.userId,
		inviteCode: row.inviteCode,
	};
}

async function resolveLfgAuthorId() {
	const row = await db
		.selectFrom("LFGPost")
		.select(({ fn }) => ["authorId", fn.countAll<number>().as("count")])
		.groupBy("authorId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.authorId ?? null;
}

/** The least recently bumped post still on the board, the furthest page from its start. */
async function resolveLfgPostId() {
	const row = await db
		.selectFrom("LFGPost")
		.select("id")
		.where(
			"updatedAt",
			">",
			dateToDatabaseTimestamp(
				sub(new Date(), { days: LFG.POST_FRESHNESS_DAYS }),
			),
		)
		.where("plusTierVisibility", "is", null)
		.orderBy("updatedAt", "asc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveLfgTournament() {
	const row = await db
		.selectFrom("TournamentTeam")
		.select(["tournamentId", "id"])
		.where("isLooking", "=", 1)
		.orderBy("id", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	return { tournamentId: row.tournamentId, teamId: row.id };
}

async function resolveAuditTournamentId() {
	const row = await db
		.selectFrom("TournamentAuditLog")
		.select(({ fn }) => ["tournamentId", fn.countAll<number>().as("count")])
		.groupBy("tournamentId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.tournamentId ?? null;
}

async function resolveXRank() {
	const playerRow = await db
		.selectFrom("XRankPlacement")
		.innerJoin("SplatoonPlayer", "SplatoonPlayer.id", "XRankPlacement.playerId")
		.select(({ fn }) => [
			"XRankPlacement.playerId",
			"SplatoonPlayer.userId",
			fn.countAll<number>().as("count"),
		])
		.where("SplatoonPlayer.userId", "is not", null)
		.groupBy("XRankPlacement.playerId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!playerRow || playerRow.userId === null) return null;

	const monthRow = await db
		.selectFrom("XRankPlacement")
		.select(({ fn }) => [
			"mode",
			"region",
			"month",
			"year",
			fn.countAll<number>().as("count"),
		])
		.groupBy(["mode", "region", "month", "year"])
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!monthRow) return null;

	return {
		userId: playerRow.userId,
		playerId: playerRow.playerId,
		mode: monthRow.mode,
		region: monthRow.region,
		month: monthRow.month,
		year: monthRow.year,
	};
}

async function resolveHeavyArtUserId() {
	const row = await db
		.selectFrom("Art")
		.select(({ fn }) => ["authorId", fn.countAll<number>().as("count")])
		.groupBy("authorId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.authorId ?? null;
}

async function resolveHeavyArtTagId() {
	const row = await db
		.selectFrom("TaggedArt")
		.select(({ fn }) => ["tagId", fn.countAll<number>().as("count")])
		.groupBy("tagId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.tagId ?? null;
}

async function resolveHeavyArtId() {
	const row = await db
		.selectFrom("ArtUserMetadata")
		.select(({ fn }) => ["artId", fn.countAll<number>().as("count")])
		.groupBy("artId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.artId ?? null;
}

async function resolveImageSubmitterId() {
	const row = await db
		.selectFrom("UnvalidatedUserSubmittedImage")
		.select(({ fn }) => ["submitterUserId", fn.countAll<number>().as("count")])
		.groupBy("submitterUserId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.submitterUserId ?? null;
}

async function resolveImageId() {
	const row = await db
		.selectFrom("UnvalidatedUserSubmittedImage")
		.select("id")
		.orderBy("id", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveVod() {
	const videoRow = await db
		.selectFrom("VideoMatch")
		.select(({ fn }) => ["videoId", fn.countAll<number>().as("count")])
		.groupBy("videoId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!videoRow) return null;

	const playerRow = await db
		.selectFrom("VideoMatchPlayer")
		.select("playerUserId")
		.where("playerUserId", "is not", null)
		.limit(1)
		.executeTakeFirst();

	const submitterRow = await db
		.selectFrom("Video")
		.select("submitterUserId")
		.where("id", "=", videoRow.videoId)
		.executeTakeFirst();

	const userId = playerRow?.playerUserId ?? submitterRow?.submitterUserId;
	if (typeof userId !== "number") return null;

	return { userId, videoId: videoRow.videoId };
}

async function resolveApiTokenUserId() {
	const row = await db
		.selectFrom("ApiToken")
		.select("userId")
		.limit(1)
		.executeTakeFirst();

	return row?.userId ?? null;
}

async function resolveDiscordTokenUserId() {
	const row = await db
		.selectFrom("UserDiscordToken")
		.select("userId")
		.limit(1)
		.executeTakeFirst();

	return row?.userId ?? null;
}

async function resolveLogInLinkCode() {
	const row = await db
		.selectFrom("LogInLink")
		.select("code")
		.limit(1)
		.executeTakeFirst();

	return row?.code ?? null;
}

async function resolveModNoteId() {
	const row = await db
		.selectFrom("ModNote")
		.select("id")
		.orderBy("id", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveBanLoggedUserId() {
	const row = await db
		.selectFrom("BanLog")
		.select(({ fn }) => ["BanLog.userId", fn.countAll().as("count")])
		.groupBy("BanLog.userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.userId ?? null;
}

const SCANNER_INGEST_SINCE_WINDOW_SECONDS = 365 * 24 * 60 * 60;

async function resolveScannerIngest() {
	const participantRow = await db
		.selectFrom("TournamentMatchGameResultParticipant")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!participantRow) return null;

	const latestGame = await db
		.selectFrom("TournamentMatchGameResultParticipant")
		.innerJoin(
			"TournamentMatchGameResult",
			"TournamentMatchGameResult.id",
			"TournamentMatchGameResultParticipant.matchGameResultId",
		)
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchGameResult.matchId",
		)
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select([
			"TournamentMatchGameResult.createdAt",
			"TournamentStage.tournamentId",
		])
		.where(
			"TournamentMatchGameResultParticipant.userId",
			"=",
			participantRow.userId,
		)
		.orderBy("TournamentMatchGameResult.createdAt", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!latestGame) return null;

	return {
		povUserId: participantRow.userId,
		tournamentId: latestGame.tournamentId,
		atMs: latestGame.createdAt * 1000,
		sinceTimestamp: latestGame.createdAt - SCANNER_INGEST_SINCE_WINDOW_SECONDS,
	};
}

async function resolveScannerIngestSendouq() {
	const memberRow = await db
		.selectFrom("GroupMember")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!memberRow) return null;

	const latestMatch = await db
		.selectFrom("GroupMatch")
		.select("GroupMatch.createdAt")
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("GroupMember")
					.select("GroupMember.userId")
					.where("GroupMember.userId", "=", memberRow.userId)
					.where((memberEb) =>
						memberEb.or([
							memberEb(
								"GroupMember.groupId",
								"=",
								memberEb.ref("GroupMatch.alphaGroupId"),
							),
							memberEb(
								"GroupMember.groupId",
								"=",
								memberEb.ref("GroupMatch.bravoGroupId"),
							),
						]),
					),
			),
		)
		.orderBy("GroupMatch.createdAt", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!latestMatch) return null;

	return {
		userId: memberRow.userId,
		atMs: latestMatch.createdAt * 1000,
		sinceTimestamp: latestMatch.createdAt - SCANNER_INGEST_SINCE_WINDOW_SECONDS,
	};
}

function resolveAvailabilityWindow() {
	const current = Availability.weekRange(new Date(), "UTC");

	return {
		weekStartsAt: current.startsAt,
		startsAt: current.startsAt,
		endsAt: Availability.weekRange(addWeeks(new Date(), 1), "UTC").endsAt,
	};
}

async function resolveTeamEventId() {
	const row = await db
		.selectFrom("TeamEvent")
		.select("id")
		.orderBy("startsAt", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveCastedTournamentId() {
	const row = await db
		.selectFrom("Tournament")
		.select("id")
		.where("castedMatchesInfo", "is not", null)
		.orderBy(sql`length("castedMatchesInfo")`, "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveHeavyLobby() {
	const row = await db
		.selectFrom("LobbySet")
		.select(({ fn }) => [
			"LobbySet.lobbyId",
			fn.max("LobbySet.id").as("setId"),
			fn.max("LobbySet.createdAt").as("createdAt"),
			fn.countAll<number>().as("count"),
		])
		.groupBy("LobbySet.lobbyId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	const player = await db
		.selectFrom("LobbySetParticipant")
		.select("LobbySetParticipant.userId")
		.where("LobbySetParticipant.setId", "=", row.setId)
		.where("LobbySetParticipant.side", "is not", null)
		.limit(1)
		.executeTakeFirst();
	if (!player) return null;

	return {
		id: row.lobbyId,
		setId: row.setId,
		userId: player.userId,
		atMs: row.createdAt * 1000,
		sinceTimestamp: row.createdAt - 7 * 24 * 60 * 60,
	};
}

const FEED_TEST_NOW_AFTER_LATEST_MATCH_SECONDS = 30 * 60;
const FEED_EVENT_USER_COUNT = 100;
const MANY_TEAM_COUNT = 25;
const FEED_ITEM_COUNT = 100;

async function resolveFeedNow() {
	const row = await db
		.selectFrom("GroupMatch")
		.select(({ fn }) => fn.max("createdAt").as("createdAt"))
		.executeTakeFirst();
	if (typeof row?.createdAt !== "number") return null;

	return Math.min(
		databaseTimestampNow(),
		row.createdAt + FEED_TEST_NOW_AFTER_LATEST_MATCH_SECONDS,
	);
}

async function resolveFeedSq() {
	const seasonRow = await db
		.selectFrom("Skill")
		.select(({ fn }) => fn.max("season").as("season"))
		.where("groupMatchId", "is not", null)
		.executeTakeFirst();
	if (typeof seasonRow?.season !== "number") return null;

	const userRow = await db
		.selectFrom("Skill")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.where("season", "=", seasonRow.season)
		.where("groupMatchId", "is not", null)
		.where("userId", "is not", null)
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (typeof userRow?.userId !== "number") return null;

	return { userId: userRow.userId, season: seasonRow.season };
}

async function resolveTopTeammatesUserId() {
	const row = await db
		.selectFrom("PlayerResult")
		.select(({ fn }) => ["ownerUserId", fn.countAll<number>().as("count")])
		.where("type", "=", "MATE")
		.groupBy("ownerUserId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.ownerUserId ?? null;
}

async function resolveFeedEventUserIds() {
	const rows = await db
		.selectFrom("FeedEvent")
		.select(({ fn }) => ["userId", fn.countAll<number>().as("count")])
		.groupBy("userId")
		.orderBy("count", "desc")
		.limit(FEED_EVENT_USER_COUNT)
		.execute();

	return rows.length > 0 ? rows.map((row) => row.userId) : null;
}

async function resolveFeedIndexerTournamentResultRowId(feedNow: number | null) {
	if (feedNow === null) return null;

	const row = await db
		.selectFrom("TournamentResult")
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.tournamentId",
			"TournamentResult.tournamentId",
		)
		.innerJoin(
			"CalendarEventDate",
			"CalendarEventDate.eventId",
			"CalendarEvent.id",
		)
		.select(sql<number | null>`min("TournamentResult"."rowid")`.as("rowId"))
		.where(
			"CalendarEventDate.startsAt",
			">=",
			feedNow - FEED_EVENT_MAX_RETENTION_DAYS * 24 * 60 * 60,
		)
		.executeTakeFirst();

	return typeof row?.rowId === "number" ? row.rowId - 1 : null;
}

async function resolveManyTeamIds() {
	const rows = await db
		.selectFrom("AllTeamMember")
		.innerJoin("AllTeam", "AllTeam.id", "AllTeamMember.teamId")
		.select(({ fn }) => [
			"AllTeamMember.teamId",
			fn.countAll<number>().as("count"),
		])
		.where("AllTeamMember.leftAt", "is", null)
		.where("AllTeam.deletedAt", "is", null)
		.groupBy("AllTeamMember.teamId")
		.orderBy("count", "desc")
		.limit(MANY_TEAM_COUNT)
		.execute();

	return rows.length > 0 ? rows.map((row) => row.teamId) : null;
}

async function resolveHeavySeries() {
	const row = await db
		.selectFrom("TournamentOrganizationSeries")
		.innerJoin(
			"CalendarEvent",
			"CalendarEvent.organizationId",
			"TournamentOrganizationSeries.organizationId",
		)
		.select(({ fn }) => [
			"TournamentOrganizationSeries.organizationId",
			"TournamentOrganizationSeries.substringMatches",
			fn.countAll<number>().as("count"),
		])
		.where("TournamentOrganizationSeries.showLeaderboard", "=", 1)
		.groupBy("TournamentOrganizationSeries.id")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	return {
		organizationId: row.organizationId,
		substringMatches: row.substringMatches,
	};
}

async function resolveScannedMatchId() {
	const row = await db
		.selectFrom("IngestedMatch")
		.select("id")
		.orderBy(sql`length("data")`, "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.id ?? null;
}

async function resolveSiteTotalCounts(): Promise<Record<
	FeedRepository.SiteTotal,
	number
> | null> {
	const users = await db
		.selectFrom("User")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.executeTakeFirst();
	const sqSets = await db
		.selectFrom("GroupMatch")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.executeTakeFirst();
	const tournaments = await db
		.selectFrom("CalendarEvent")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.where("tournamentId", "is not", null)
		.executeTakeFirst();
	const art = await db
		.selectFrom("Art")
		.select(({ fn }) => fn.countAll<number>().as("count"))
		.executeTakeFirst();
	if (!users?.count) return null;

	return {
		USERS: users.count,
		SQ_SETS: sqSets?.count ?? 0,
		TOURNAMENTS: tournaments?.count ?? 0,
		ART: art?.count ?? 0,
	};
}

async function resolveFeedCommentItemIds() {
	const rows = await db
		.selectFrom("FeedComment")
		.select(({ fn }) => ["itemId", fn.countAll<number>().as("count")])
		.groupBy("itemId")
		.orderBy("count", "desc")
		.limit(FEED_ITEM_COUNT)
		.execute();

	return rows.length > 0 ? rows.map((row) => row.itemId) : null;
}

async function resolveFeedReactionItemIds() {
	const rows = await db
		.selectFrom("FeedReaction")
		.select(({ fn }) => ["itemId", fn.countAll<number>().as("count")])
		.groupBy("itemId")
		.orderBy("count", "desc")
		.limit(FEED_ITEM_COUNT)
		.execute();

	return rows.length > 0 ? rows.map((row) => row.itemId) : null;
}

async function resolveBroadcast() {
	const rows = await db
		.selectFrom("TournamentBroadcast")
		.select(["tournamentId", "platform", "account", "chatRoomId"])
		.orderBy("id", "desc")
		.limit(25)
		.execute();
	const [newest] = rows;
	if (!newest) return null;

	return {
		tournamentId: newest.tournamentId,
		channel: { platform: newest.platform, account: newest.account },
		chatRoomIds: rows
			.map((row) => row.chatRoomId)
			.filter((id) => typeof id === "number"),
	};
}

async function resolveBroadcastProgram() {
	const row = await db
		.selectFrom("UserBroadcastSetup")
		.leftJoin(
			"TournamentBroadcast",
			"TournamentBroadcast.id",
			"UserBroadcastSetup.broadcastId",
		)
		.select([
			"UserBroadcastSetup.programKey",
			"UserBroadcastSetup.userId",
			"TournamentBroadcast.tournamentId",
		])
		.orderBy(sql`"UserBroadcastSetup"."broadcastId" is not null`, "desc")
		.orderBy("UserBroadcastSetup.id", "desc")
		.limit(1)
		.executeTakeFirst();
	if (!row) return null;

	return {
		programKey: row.programKey,
		userId: row.userId,
		tournamentId: row.tournamentId,
	};
}

async function resolveManyTournamentMatchIds() {
	const tournamentId = await resolveHeaviestBracketTournamentId();
	if (tournamentId === null) return null;

	const rows = await db
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select("TournamentMatch.id")
		.where("TournamentStage.tournamentId", "=", tournamentId)
		.limit(64)
		.execute();

	return rows.length > 0 ? rows.map((row) => row.id) : null;
}

async function resolveCalendarFeedToken() {
	const row = await db
		.selectFrom("UserCalendarFeed")
		.select("UserCalendarFeed.token")
		.orderBy("UserCalendarFeed.id", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.token ?? null;
}

async function resolveHeavyMapNoteStageId(heavyUser: { id: number } | null) {
	if (!heavyUser) return null;

	const row = await db
		.selectFrom("MapNoteTab")
		.innerJoin("MapNote", "MapNote.id", "MapNoteTab.noteId")
		.select(({ fn }) => [
			"MapNoteTab.stageId",
			fn.countAll<number>().as("count"),
		])
		.where("MapNote.authorId", "=", heavyUser.id)
		.groupBy("MapNoteTab.stageId")
		.orderBy("count", "desc")
		.limit(1)
		.executeTakeFirst();

	return row?.stageId ?? null;
}
