import { isAfter, minutesToMilliseconds, sub, subDays } from "date-fns";
import { ServerConfig } from "~/config.server";
import {
	type AuthenticatedUser,
	getUser,
	requireUser,
} from "~/features/auth/core/user.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { clearCombinedStreamsCache } from "~/features/core/streams/streams.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import * as BracketRepository from "~/features/tournament-bracket/BracketRepository.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import { getTentativeTier } from "~/features/tournament-organization/core/tentativeTiers.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import { LRUCache } from "~/modules/cache";
import { hasPermission } from "~/modules/permissions/utils";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import { type Params, redirect } from "~/utils/http";
import {
	errorToastIfFalsy,
	notFound,
	notFoundIfNullish,
	parseParams,
} from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import type { Unwrapped } from "~/utils/types";
import type { Bracket } from "./Bracket";
import * as Engine from "./engine";
import type { BracketData } from "./engine/types";
import { RunningTournaments } from "./RunningTournaments.server";
import {
	type BracketDerivedMeta,
	type OptionalIdObject,
	type SerializedBracket,
	Tournament,
	type TournamentStream,
} from "./Tournament";

/** Everything a tournament is made of including brackets and streams. */
export async function tournamentData(tournamentId: number) {
	const ctx = await TournamentRepository.findById(tournamentId);
	if (!ctx) return null;

	const data = await BracketRepository.findByTournamentId(tournamentId);
	const tournamentHasStarted = data.stage.length > 0;

	const tentativeTier =
		!ctx.tier && ctx.organization?.id
			? getTentativeTier(ctx.organization.id, ctx.name)
			: null;

	return {
		data,
		participatedUsers:
			await TournamentRepository.findParticipatedUserIdsById(tournamentId),
		streams: await fetchTournamentStreams(tournamentId),
		divisionTiers:
			await TournamentRepository.findDivisionTiersByTournamentId(tournamentId),
		ctx: {
			...ctx,
			tentativeTier,
			streamQueue: streamQueueWithStatuses({
				entries: ctx.streamQueue,
				data,
				isLan: ctx.venue !== null,
			}),
			teams: ctx.teams.map(
				({
					teamLogoUrl,
					pickupAvatarUrl,
					inviteCode: _inviteCode,
					...team
				}): TournamentDataTeam => ({
					...team,
					logoUrl:
						teamLogoUrl ?? (tournamentHasStarted ? pickupAvatarUrl : null),
				}),
			),
		},
	};
}

function streamQueueWithStatuses({
	entries,
	data,
	isLan,
}: {
	entries: StreamQueue.StreamQueueEntry[];
	data: BracketData;
	isLan: boolean;
}): StreamQueue.StreamQueueEntryWithStatus[] {
	if (entries.length === 0) return [];

	const statuses = Engine.matchStatuses(data);
	const unneededBracketResetMatchIds =
		Engine.unneededBracketResetMatchIds(data);
	const matchesById = new Map(data.match.map((match) => [match.id, match]));

	return entries.map((entry) => {
		const match =
			entry.matchId !== null ? matchesById.get(entry.matchId) : undefined;
		const status = match ? statuses.get(match.id) : undefined;

		return {
			...entry,
			status: StreamQueue.entryStatus({
				entry,
				match:
					match && status
						? {
								status,
								hasScore:
									(match.opponent1?.score ?? 0) +
										(match.opponent2?.score ?? 0) >
									0,
								teamIds: [
									match.opponent1?.id ?? null,
									match.opponent2?.id ?? null,
								],
								willNotBePlayed: unneededBracketResetMatchIds.has(match.id),
							}
						: null,
				isLan,
			}),
		};
	});
}

/** Read fresh, bypassing the cache whose copy (read once per fill) only serves server-side consumers. */
export async function fetchTournamentStreams(
	tournamentId: number,
): Promise<TournamentStream[]> {
	const { participantStreams, castStreams } =
		await TournamentRepository.findStreamsByTournamentId(tournamentId);

	const memberStreams = participantStreams.map((stream) => ({
		platform: stream.platform,
		account: stream.account,
		videoId: stream.videoId,
		thumbnailUrl: stream.thumbnailUrl,
		viewerCount: stream.viewerCount,
		userId: stream.userId as number | null,
		teamId: stream.teamId as number | null,
		user: {
			id: stream.id,
			username: stream.username,
			customUrl: stream.customUrl,
			avatar: stream.avatar,
		},
	}));

	const casts = castStreams.map((stream) => ({
		platform: stream.platform,
		account: stream.account,
		videoId: stream.videoId,
		thumbnailUrl: stream.thumbnailUrl,
		viewerCount: stream.viewerCount,
		userId: null,
		teamId: null,
		user: null,
	}));

	return [...memberStreams, ...casts].sort(
		(a, b) => b.viewerCount - a.viewerCount,
	);
}

export type TournamentData = NonNullable<Unwrapped<typeof tournamentData>>;

/** What the layout ships: everything every view needs but the brackets' state (`bracketsMetaCached`, loaded apart as set endings change it). Match data is loaded per bracket by the bracket views. */
export type TournamentLayoutData = {
	ctx: TournamentData["ctx"];
};

/** No per member profile data, map pool or invite code, see {@link tournamentTeamsFullCached} for those. */
export type TournamentDataTeam = Omit<
	TournamentRepository.FindById["teams"][number],
	"teamLogoUrl" | "pickupAvatarUrl" | "inviteCode"
> & {
	/**
	 * Linked team logo, falling back to the pickup avatar once started. Views showing pickup avatars
	 * before that (own team, organizer) read them off {@link tournamentTeamsFullCached}, censored per viewer.
	 */
	logoUrl: string | null;
};

/** The parts of a tournament that decide whether it may be seen at all. */
type TournamentVisibilityCtx = Pick<
	TournamentData["ctx"],
	"permissions" | "settings"
>;

/**
 * Every query under the tournament layout must run this (normally via {@link tournamentFromParams}):
 * each can be called without the layout query's check.
 *
 * @throws {Response} 404 if the tournament is a draft the user is not an organizer of
 */
export function requireTournamentVisible(args: {
	ctx: TournamentVisibilityCtx;
	user: OptionalIdObject;
}) {
	if (!isTournamentVisible(args)) notFound();
}

/** Whether the user may see the tournament at all: anyone, unless it's a draft they don't organize. */
export function isTournamentVisible({
	ctx,
	user,
}: {
	ctx: TournamentVisibilityCtx;
	user: OptionalIdObject;
}) {
	return !ctx.settings.isDraft || hasPermission(ctx, "ORGANIZE", user);
}

/**
 * The shared cached tournament, for paths that take a tournament id without going through {@link tournamentFromParams}.
 *
 * @throws {Response} 404 if the tournament doesn't exist or is a draft the user is not an organizer of
 */
export async function requireVisibleTournament(tournamentId: number) {
	const tournament = await tournamentSharedCached(tournamentId);
	requireTournamentVisible({ ctx: tournament.ctx, user: getUser() });

	return tournament;
}

type TournamentFriendCodeCtx = Pick<
	TournamentData["ctx"],
	"permissions" | "settings"
> & {
	startsAt: number | Date;
};

/** Organizers see the participants' friend codes only for a while after the start. Leagues run for many weeks, so theirs stay visible for longer. */
export function canSeeTournamentFriendCodes({
	ctx,
	user,
}: {
	ctx: TournamentFriendCodeCtx;
	user: OptionalIdObject;
}) {
	const friendCodeVisibilityDays = ctx.settings.isLeague ? 120 : 30;
	const startsAt =
		ctx.startsAt instanceof Date
			? ctx.startsAt
			: databaseTimestampToDate(ctx.startsAt);
	const tournamentStartedRecently = isAfter(
		startsAt,
		subDays(new Date(), friendCodeVisibilityDays),
	);

	return tournamentStartedRecently && hasPermission(ctx, "ORGANIZE", user);
}

/** Pickup avatars and map pools of teams are only revealed to organizers (and the team itself) before the start. */
export function isTournamentTeamInfoRevealed({
	tournament,
	user,
}: {
	tournament: Pick<TournamentData, "ctx" | "data">;
	user: OptionalIdObject;
}) {
	return (
		tournament.data.stage.length > 0 ||
		hasPermission(tournament.ctx, "ORGANIZE", user)
	);
}

/** Guards a single `_action` branch; whole-route guards use {@link tournamentFromParams} with `for: "organizer"`. */
export function requireTournamentOrganizer(
	tournament: Tournament,
	user: AuthenticatedUser,
	message = "Not an organizer",
) {
	errorToastIfFalsy(tournament.isOrganizer(user), message);
}

/** Throws an error toast unless the user is an admin. */
export function requireTournamentAdmin(
	tournament: Tournament,
	user: AuthenticatedUser,
) {
	errorToastIfFalsy(tournament.isAdmin(user), "Not a tournament admin");
}

type TournamentFromParamsOptions = {
	for: "view" | "action" | "organizer" | "organizerView" | "admin";
};

/**
 * Preamble of `to.$id.*` queries and mutations: parses the id (404 on invalid), loads and guards.
 *
 * - `view`: anyone the tournament is visible to; shared cached instance, amortizing bracket building.
 * - `action`: any logged-in user; fresh read for mutations doing their own authorization.
 * - `organizer` / `admin`: like `action` but others are redirected to the tournament front page.
 * - `organizerView`: like `organizer` on the shared cached instance, for queries.
 */
export async function tournamentFromParams(
	params: Params<string>,
	opts: { for: "view" },
): Promise<{
	tournament: Tournament;
	tournamentId: number;
	user: AuthenticatedUser | undefined;
}>;
export async function tournamentFromParams(
	params: Params<string>,
	opts: { for: "action" | "organizer" | "organizerView" | "admin" },
): Promise<{
	tournament: Tournament;
	tournamentId: number;
	user: AuthenticatedUser;
}>;
export async function tournamentFromParams(
	params: Params<string>,
	opts: TournamentFromParamsOptions,
) {
	const { id: tournamentId } = parseParams({ params, schema: idObject });

	if (opts.for === "view") {
		const tournament = await requireVisibleTournament(tournamentId);

		return { tournament, tournamentId, user: getUser() };
	}

	// a missing or hidden tournament is a 404 before a logged out viewer's 401, as for its pages' layout
	const tournament =
		opts.for === "organizerView"
			? await tournamentSharedCached(tournamentId)
			: await tournamentFromDB(tournamentId);
	requireTournamentVisible({ ctx: tournament.ctx, user: getUser() });
	const user = requireUser();

	const isAuthorized =
		opts.for === "action" ||
		(opts.for === "admin"
			? tournament.isAdmin(user)
			: tournament.isOrganizer(user));
	if (!isAuthorized) {
		throw redirect(
			tournamentLandingPage({ tournamentId, status: tournament.status }),
		);
	}

	return { tournament, tournamentId, user };
}

export async function tournamentFromDB(tournamentId: number) {
	const data = notFoundIfNullish(await tournamentData(tournamentId));

	const tournament = new Tournament(data);
	syncTournamentToRegistry(tournament);

	return tournament;
}

/**
 * Prompts the users' clients to refetch their header status after a change to the tournament.
 * Fills the (just cleared) cache and syncs the registry from that one rebuild so the refetch
 * reads post-change state and the revalidation that follows the mutation finds a warm cache.
 */
export async function notifyTournamentStatusChanged(
	tournamentId: number,
	userIds: number[],
) {
	if (userIds.length === 0) return;

	await refreshTournamentCache(tournamentId);
	ChatSystemMessage.notifyStatusChanged(userIds);
}

/**
 * Rebuilds the tournament after a write into the (just cleared) cache and syncs the registry from it,
 * so the revalidation that follows the mutation finds a warm cache instead of building it again.
 */
export async function refreshTournamentCache(tournamentId: number) {
	const tournament = await tournamentSharedCached(tournamentId);
	syncTournamentToRegistry(tournament);

	return tournament;
}

const TOURNAMENT_DATA_CACHE_MAX_ENTRIES = 250;
const TOURNAMENT_DATA_CACHE_TTL_MS = minutesToMilliseconds(30);

type TournamentDataCacheEntry = {
	storedAt: number;
	// concurrent requests for the same tournament reuse the same resolving promise
	data: ReturnType<typeof tournamentData>;
	// brackets are the same for every viewer, build once per cache fill
	tournament?: Tournament;
};

const tournamentDataCache = new LRUCache<number, TournamentDataCacheEntry>({
	max: TOURNAMENT_DATA_CACHE_MAX_ENTRIES,
});

export async function tournamentDataCached(tournamentId: number) {
	if (ServerConfig.disableCache) {
		return notFoundIfNullish(await tournamentData(tournamentId));
	}

	return notFoundIfNullish(await tournamentDataCacheEntry(tournamentId).data);
}

/** Shared by every request for the lifetime of the cache entry, so brackets are built once per fill. */
export async function tournamentSharedCached(tournamentId: number) {
	if (ServerConfig.disableCache) {
		return new Tournament(
			notFoundIfNullish(await tournamentData(tournamentId)),
		);
	}

	const entry = tournamentDataCacheEntry(tournamentId);

	if (!entry.tournament) {
		entry.tournament = new Tournament(notFoundIfNullish(await entry.data));
	}

	if (
		!RunningTournaments.has(tournamentId) &&
		hasImminentBracket(entry.tournament)
	) {
		syncTournamentToRegistry(entry.tournament);
	}

	return entry.tournament;
}

/** State of every bracket without the match data it derives from. */
export async function bracketsMetaCached(
	tournamentId: number,
): Promise<BracketDerivedMeta[]> {
	return (await tournamentSharedCached(tournamentId)).bracketsDerivedMeta;
}

/**
 * In the shape {@link Tournament.withBrackets} revives. With a `groupId` only that group's rounds and
 * matches are included, every group still listed so the view can offer switching.
 */
export function serializeBracket(
	bracket: Bracket,
	args?: { groupId: number | null },
): SerializedBracket {
	return {
		id: bracket.id,
		idx: bracket.idx,
		preview: bracket.preview,
		data: args?.groupId ? groupsData(bracket.data, args.groupId) : bracket.data,
		type: bracket.type,
		participantsReady: bracket.participantsReady,
		name: bracket.name,
		teamsPendingCheckIn: bracket.teamsPendingCheckIn,
		createdAt: bracket.createdAt ?? null,
		sources: bracket.sources,
		previewSeeding: bracket.previewSeeding,
		settings: bracket.settings,
		requiresCheckIn: bracket.requiresCheckIn,
		startTime: bracket.startTime
			? dateToDatabaseTimestamp(bracket.startTime)
			: null,
	};
}

function groupsData(
	data: SerializedBracket["data"],
	groupId: number,
): SerializedBracket["data"] {
	return {
		...data,
		round: data.round.filter((round) => round.groupId === groupId),
		match: data.match.filter((match) => match.groupId === groupId),
	};
}

function tournamentDataCacheEntry(tournamentId: number) {
	const cached = tournamentDataCache.get(tournamentId);
	if (cached && Date.now() - cached.storedAt < TOURNAMENT_DATA_CACHE_TTL_MS) {
		return cached;
	}

	const entry: TournamentDataCacheEntry = {
		storedAt: Date.now(),
		data: tournamentData(tournamentId),
	};
	entry.data.catch(() => {
		if (tournamentDataCache.get(tournamentId) === entry) {
			tournamentDataCache.delete(tournamentId);
		}
	});

	tournamentDataCache.set(tournamentId, entry);

	return entry;
}

/** Team with its full roster. */
export type TournamentTeamFull = Unwrapped<typeof tournamentTeamsFullCached>;

type TournamentTeamsCacheEntry = {
	storedAt: number;
	teams: ReturnType<typeof TournamentRepository.findTeamsFullByTournamentId>;
	anonymousCensored?: ReturnType<typeof censoredTeams>;
};

const tournamentTeamsCache = new LRUCache<number, TournamentTeamsCacheEntry>({
	max: TOURNAMENT_DATA_CACHE_MAX_ENTRIES,
});

/** Full rosters censored for the viewer. Own cache slice so the much smaller layout data needn't carry them. */
export async function tournamentTeamsFullCached({
	user,
	tournamentId,
}: {
	user?: { id: number };
	tournamentId: number;
}) {
	const ctx = await tournamentDataCached(tournamentId);

	const revealInfo = isTournamentTeamInfoRevealed({ tournament: ctx, user });
	const isOrganizer = hasPermission(ctx.ctx, "ORGANIZE", user);

	if (ServerConfig.disableCache) {
		return censoredTeams({
			teams:
				await TournamentRepository.findTeamsFullByTournamentId(tournamentId),
			revealInfo,
			isOrganizer,
			user,
		});
	}

	const entry = tournamentTeamsCacheEntry(tournamentId);
	const teams = await entry.teams;

	if (user) return censoredTeams({ teams, revealInfo, isOrganizer, user });

	if (!entry.anonymousCensored) {
		entry.anonymousCensored = censoredTeams({
			teams,
			revealInfo,
			isOrganizer,
		});
	}

	return entry.anonymousCensored;
}

/** {@link tournamentTeamsFullCached} in seed order, which is not the order the rows come back in. */
export async function tournamentTeamsFullInSeedOrder({
	tournament,
	user,
}: {
	tournament: Tournament;
	user?: { id: number };
}) {
	const rosterByTeamId = new Map(
		(
			await tournamentTeamsFullCached({ tournamentId: tournament.ctx.id, user })
		).map((team) => [team.id, team]),
	);

	return tournament.ctx.teams.flatMap((team) => {
		const withRoster = rosterByTeamId.get(team.id);
		return withRoster ? [withRoster] : [];
	});
}

function tournamentTeamsCacheEntry(tournamentId: number) {
	const cached = tournamentTeamsCache.get(tournamentId);
	if (cached && Date.now() - cached.storedAt < TOURNAMENT_DATA_CACHE_TTL_MS) {
		return cached;
	}

	const entry: TournamentTeamsCacheEntry = {
		storedAt: Date.now(),
		teams: TournamentRepository.findTeamsFullByTournamentId(tournamentId),
	};
	entry.teams.catch(() => {
		if (tournamentTeamsCache.get(tournamentId) === entry) {
			tournamentTeamsCache.delete(tournamentId);
		}
	});

	tournamentTeamsCache.set(tournamentId, entry);

	return entry;
}

function censoredTeams({
	teams,
	revealInfo,
	isOrganizer,
	user,
}: {
	teams: TournamentRepository.TeamFull[];
	revealInfo: boolean;
	isOrganizer: boolean;
	user?: { id: number };
}) {
	return teams.map((team) => {
		const isOwnTeam = team.members.some((member) => member.userId === user?.id);
		const pickupAvatarUrl =
			revealInfo || isOwnTeam ? team.pickupAvatarUrl : null;

		return {
			...team,
			members: isOrganizer
				? team.members
				: team.members.map((member) => ({ ...member, isFreshAccount: false })),
			mapPool: revealInfo || isOwnTeam ? team.mapPool : null,
			pickupAvatarUrl,
			logoUrl: team.team?.logoUrl ?? pickupAvatarUrl,
			inviteCode: isOwnTeam ? team.inviteCode : null,
		};
	});
}

type TournamentPlayersCacheEntry = {
	storedAt: number;
	players: ReturnType<
		typeof TournamentMatchRepository.findUserParticipationByTournamentId
	>;
};

const tournamentPlayersCache = new LRUCache<
	number,
	TournamentPlayersCacheEntry
>({
	max: TOURNAMENT_DATA_CACHE_MAX_ENTRIES,
});

/** Users who played in the tournament with the ids of their matches. Own cache slice, cleared along with the rest of the tournament's caches. */
export async function tournamentPlayersCached(tournamentId: number) {
	if (ServerConfig.disableCache) {
		return TournamentMatchRepository.findUserParticipationByTournamentId(
			tournamentId,
		);
	}

	const cached = tournamentPlayersCache.get(tournamentId);
	if (cached && Date.now() - cached.storedAt < TOURNAMENT_DATA_CACHE_TTL_MS) {
		return cached.players;
	}

	const entry: TournamentPlayersCacheEntry = {
		storedAt: Date.now(),
		players:
			TournamentMatchRepository.findUserParticipationByTournamentId(
				tournamentId,
			),
	};
	entry.players.catch(() => {
		if (tournamentPlayersCache.get(tournamentId) === entry) {
			tournamentPlayersCache.delete(tournamentId);
		}
	});

	tournamentPlayersCache.set(tournamentId, entry);

	return entry.players;
}

/** `keepRosters` for writes that leave every team's members, check-ins, active roster and map pool as they were e.g. score reports. */
export function clearTournamentDataCache(
	tournamentId: number,
	{ keepRosters = false }: { keepRosters?: boolean } = {},
) {
	tournamentDataCache.delete(tournamentId);
	tournamentPlayersCache.delete(tournamentId);
	if (!keepRosters) {
		tournamentTeamsCache.delete(tournamentId);
	}
}

export function clearAllTournamentDataCache() {
	tournamentDataCache.clear();
	tournamentTeamsCache.clear();
	tournamentPlayersCache.clear();
}

const RUNNING_TOURNAMENT_MAX_AGE_HOURS = 6;

function mostRecentStartTime(tournament: Tournament) {
	const bracketStartTimes = tournament.ctx.settings.bracketProgression
		.filter((b) => b.startTime)
		.map((b) => databaseTimestampToDate(b.startTime!));

	// a bracket actually starting keeps the tournament live even when it was
	// never scheduled, or the schedule has long slipped
	const actualBracketStartTimes = tournament.brackets
		.filter((bracket) => !bracket.preview && bracket.createdAt)
		.map((bracket) => databaseTimestampToDate(bracket.createdAt!));

	const allStartTimes = [
		tournament.ctx.startsAt,
		...bracketStartTimes,
		...actualBracketStartTimes,
	];

	return allStartTimes
		.filter((t) => t <= new Date())
		.sort((a, b) => b.getTime() - a.getTime())[0];
}

/** A scheduled bracket the tournament is about to resume with, e.g. day 2 of a two day event once its check-in opens. */
function hasImminentBracket(tournament: Tournament) {
	const opensAt = new Date(Date.now() + TOURNAMENT.BRACKET_CHECK_IN_WINDOW_MS);

	return tournament.ctx.settings.bracketProgression.some((bracket) => {
		if (!bracket.startTime) return false;

		const startTime = databaseTimestampToDate(bracket.startTime);

		return startTime > new Date() && startTime <= opensAt;
	});
}

function isTournamentLive(tournament: Tournament) {
	if (tournament.isTest) return false;
	if (!tournament.hasStarted || tournament.everyBracketOver) return false;
	if (hasImminentBracket(tournament)) return true;

	const cutoff = sub(new Date(), { hours: RUNNING_TOURNAMENT_MAX_AGE_HOURS });
	const latestStartTime = mostRecentStartTime(tournament);

	return Boolean(latestStartTime && latestStartTime >= cutoff);
}

/** Evicts no longer live tournaments (e.g. abandoned ones whose latest day started over 6 hours ago). */
export function evictStaleRunningTournaments() {
	for (const tournament of RunningTournaments.all) {
		syncTournamentToRegistry(tournament);
	}
}

function syncTournamentToRegistry(tournament: Tournament) {
	const isRunning = isTournamentLive(tournament);
	const wasInRegistry = RunningTournaments.has(tournament.ctx.id);

	if (isRunning) {
		RunningTournaments.add(tournament);
		if (!wasInRegistry) {
			clearCombinedStreamsCache();
		}
	} else {
		if (wasInRegistry) {
			clearCombinedStreamsCache();
		}
		RunningTournaments.remove(tournament.ctx.id);
	}
}

/** E2E workers call this (via `/refresh-caches`) after writing tournaments straight into the database file. */
export async function refreshRunningTournaments() {
	RunningTournaments.clear();

	await primeRunningTournamentsCache();
}

async function primeRunningTournamentsCache() {
	const tournamentIds = await TournamentRepository.findRunningTournamentIds();

	for (const tournamentId of tournamentIds) {
		const data = await tournamentData(tournamentId);
		if (!data) continue;

		const tournament = new Tournament(data);
		syncTournamentToRegistry(tournament);
	}
}

await primeRunningTournamentsCache();
