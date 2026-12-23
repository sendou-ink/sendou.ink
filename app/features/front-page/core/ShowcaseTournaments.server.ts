import cachified from "@epic-web/cachified";
import { hoursToMilliseconds } from "date-fns";
import * as R from "remeda";
import type { ShowcaseCalendarEvent } from "~/features/calendar/calendar-types";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import {
	getBracketProgressionLabel,
	tournamentIsRanked,
} from "~/features/tournament/tournament-utils";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import * as SeriesTeamCount from "~/features/tournament-organization/core/SeriesTeamCount.server";
import { getTentativeTier } from "~/features/tournament-organization/core/tentativeTiers.server";
import { truncateWithOverflow } from "~/utils/arrays";
import { cache, ttl } from "~/utils/cache.server";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import type { CommonUser } from "~/utils/kysely.server";

interface ParticipationInfo {
	participants: Set<ShowcaseCalendarEvent["id"]>;
	organizers: Set<ShowcaseCalendarEvent["id"]>;
}

export async function upcomingTournaments(): Promise<ShowcaseCalendarEvent[]> {
	const tournaments = await cachedTournaments();
	return tournaments.upcoming;
}

/** Front page: the showcased upcoming tournaments and the recent results. */
export async function frontPageTournaments(): Promise<{
	showcase: ShowcaseCalendarEvent[];
	results: ShowcaseCalendarEvent[];
}> {
	const tournaments = await cachedTournaments();

	return {
		showcase: await showcaseTournamentsBetween({
			from: databaseTimestampSixHoursAgo(),
			to: databaseTimestampWeekFromNow(),
		}),
		results: tournaments.results,
	};
}

/** The upcoming tournaments the user organizes and the non-hidden ones they play in. */
export async function upcomingOfUser(userId: number): Promise<{
	organizingFor: ShowcaseCalendarEvent[];
	participatingFor: ShowcaseCalendarEvent[];
}> {
	const tournaments = await cachedTournaments();
	const participation = await cachedParticipationInfo(
		userId,
		tournaments.upcoming,
	);

	return {
		organizingFor: tournaments.upcoming.filter((tournament) =>
			participation.organizers.has(tournament.id),
		),
		participatingFor: tournaments.upcoming.filter(
			(tournament) =>
				!tournament.hidden && participation.participants.has(tournament.id),
		),
	};
}

/** The tournaments starting in the range the front page would showcase, soonest first. */
export async function showcaseTournamentsBetween(range: {
	from: number;
	to: number;
}): Promise<ShowcaseCalendarEvent[]> {
	const tournaments = await cachedTournaments();

	return resolveShowcaseTournaments(
		tournaments.upcoming.filter((tournament) => !tournament.hidden),
		range,
	);
}

let participationInfoMap: Map<CommonUser["id"], ParticipationInfo> | null =
	null;

const emptyParticipationInfo = (): ParticipationInfo => ({
	participants: new Set(),
	organizers: new Set(),
});

export function clearParticipationInfoMap() {
	participationInfoMap = null;
}

export function addToCached({
	userId,
	tournamentId,
	type,
}: {
	userId: number;
	tournamentId: number;
	type: "participant" | "organizer";
}) {
	if (!participationInfoMap) return;

	const participation =
		participationInfoMap.get(userId) ?? emptyParticipationInfo();

	if (type === "participant") {
		participation.participants.add(tournamentId);
	} else if (type === "organizer") {
		participation.organizers.add(tournamentId);
	}

	participationInfoMap.set(userId, participation);
}

export function removeFromCached({
	userId,
	tournamentId,
	type,
}: {
	userId: number;
	tournamentId: number;
	type: "participant" | "organizer";
}) {
	if (!participationInfoMap) return;

	const participation = participationInfoMap.get(userId);
	if (!participation) return;

	if (type === "participant") {
		participation.participants.delete(tournamentId);
	} else if (type === "organizer") {
		participation.organizers.delete(tournamentId);
	}

	participationInfoMap.set(userId, participation);
}

/** Refreshes one cached showcase tournament's team & participant counts; no-op if not cached. */
export async function refreshCachedTournamentCounts(tournamentId: number) {
	if (!cache.has(SHOWCASE_TOURNAMENTS_CACHE_KEY)) return;

	const tournaments = await cachedTournaments();
	const cachedTournament = tournaments.upcoming.find(
		(tournament) => tournament.id === tournamentId,
	);
	if (!cachedTournament) return;

	const counts =
		await TournamentRepository.findShowcaseCountsById(tournamentId);
	if (!counts) return;

	cachedTournament.teamsCount = counts.teamsCount;
	cachedTournament.membersCount = counts.membersCount;
}

async function cachedParticipationInfo(
	userId: number,
	tournaments: ShowcaseCalendarEvent[],
): Promise<ParticipationInfo> {
	if (participationInfoMap) {
		return participationInfoMap.get(userId) ?? emptyParticipationInfo();
	}

	const participation = await tournamentsToParticipationInfoMap(tournaments);
	participationInfoMap = participation;

	return participation.get(userId) ?? emptyParticipationInfo();
}

const SHOWCASE_TOURNAMENTS_CACHE_KEY = "front-tournaments-list";

export const clearCachedTournaments = () =>
	cache.delete(SHOWCASE_TOURNAMENTS_CACHE_KEY);

async function cachedTournaments() {
	return cachified({
		key: SHOWCASE_TOURNAMENTS_CACHE_KEY,
		cache,
		ttl: ttl(hoursToMilliseconds(2)),
		async getFreshValue() {
			const tournaments = await TournamentRepository.findAllForShowcase();
			const mapped = tournaments.map(mapTournamentFromDB);

			return deleteExtraResults(mapped);
		},
	});
}

function deleteExtraResults(tournaments: ShowcaseCalendarEvent[]) {
	const threeDaysAgo = databaseTimestampThreeDaysAgo();
	const nonResults = tournaments.filter(
		(tournament) =>
			tournament.firstPlacers.length === 0 &&
			!tournament.isFinalized &&
			tournament.startsAt > threeDaysAgo,
	);

	const rankedResults = tournaments
		.filter(
			(tournament) => tournament.firstPlacers.length > 0 && tournament.isRanked,
		)
		.sort((a, b) => showcaseScore(b) - showcaseScore(a));
	const nonRankedResults = tournaments
		.filter(
			(tournament) =>
				tournament.firstPlacers.length > 0 && !tournament.isRanked,
		)
		.sort((a, b) => showcaseScore(b) - showcaseScore(a));

	const rankedResultsToKeep = rankedResults.slice(0, 4);
	// min 2, max 6 non ranked results
	const nonRankedResultsToKeep = nonRankedResults.slice(
		0,
		6 - rankedResultsToKeep.length,
	);

	return {
		results: [...rankedResultsToKeep, ...nonRankedResultsToKeep].sort(
			(a, b) => b.startsAt - a.startsAt,
		),
		upcoming: nonResults,
	};
}

async function resolveShowcaseTournaments(
	tournaments: ShowcaseCalendarEvent[],
	{ from, to }: { from: number; to: number },
): Promise<ShowcaseCalendarEvent[]> {
	const expectedTeamCount = await SeriesTeamCount.lookup();
	const sorted = R.sortBy(
		tournaments.filter(
			(tournament) => tournament.startsAt > from && tournament.startsAt < to,
		),
		[
			(tournament) =>
				expectedTeamCount({
					organizationId: tournament.organizationId,
					name: tournament.name,
					teamCount: tournament.teamsCount,
				}),
			"desc",
		],
	);

	const ranked = sorted.filter((tournament) => tournament.isRanked).slice(0, 3);
	// min 3, max 6 non ranked
	const nonRanked = sorted
		.filter((tournament) => !tournament.isRanked)
		.slice(0, 6 - ranked.length);

	return [...ranked, ...nonRanked].sort((a, b) => a.startsAt - b.startsAt);
}

async function tournamentsToParticipationInfoMap(
	tournaments: ShowcaseCalendarEvent[],
): Promise<Map<CommonUser["id"], ParticipationInfo>> {
	const tournamentIds = tournaments.map((tournament) => tournament.id);
	const tournamentsWithUsers =
		await TournamentRepository.findRelatedUsersByTournamentIds(tournamentIds);

	const result: Map<CommonUser["id"], ParticipationInfo> = new Map();

	const addToMap = (
		userId: number,
		tournamentId: number,
		type: "participant" | "organizer",
	) => {
		const participation = result.get(userId) ?? emptyParticipationInfo();

		if (type === "participant") {
			participation.participants.add(tournamentId);
		} else if (type === "organizer") {
			participation.organizers.add(tournamentId);
		}

		result.set(userId, participation);
	};

	for (const tournament of tournamentsWithUsers) {
		for (const { userId } of tournament.teamMembers) {
			addToMap(userId, tournament.id, "participant");
		}

		for (const { userId } of tournament.staff) {
			addToMap(userId, tournament.id, "organizer");
		}

		addToMap(tournament.authorId, tournament.id, "organizer");
	}

	return result;
}

const MEMBERS_TO_SHOW = 5;

function mapTournamentFromDB(
	tournament: TournamentRepository.ForShowcase,
): ShowcaseCalendarEvent {
	const firstPlacers = resolveFirstPlacers(tournament);

	const tentativeTier =
		tournament.tier === null &&
		tournament.organizationId !== null &&
		!tournament.firstPlacers.length
			? getTentativeTier(tournament.organizationId, tournament.name)
			: null;

	return {
		type: "showcase",
		url: tournamentLandingPage({
			tournamentId: tournament.id,
			status: tournament.tournamentStatus,
		}),
		id: tournament.id,
		authorId: tournament.authorId,
		organizationId: tournament.organizationId,
		name: tournament.name,
		startsAt: tournament.startsAt,
		teamsCount: tournament.teamsCount,
		membersCount: tournament.membersCount,
		logoUrl: tournament.logoUrl,
		organization: tournament.organization
			? {
					name: tournament.organization.name,
					slug: tournament.organization.slug,
				}
			: null,
		isRanked: tournamentIsRanked({
			isSetAsRanked: tournament.settings.isRanked,
			startsAt: databaseTimestampToDate(tournament.startsAt),
			minMembersPerTeam: tournament.settings.minMembersPerTeam ?? 4,
			isTest: tournament.settings.isTest ?? false,
		}),
		tier: tournament.tier ?? null,
		tentativeTier,
		hidden: Boolean(tournament.hidden),
		isFinalized: Boolean(tournament.isFinalized),
		minMembersPerTeam: tournament.settings.minMembersPerTeam ?? 4,
		modes: null,
		hasVods: (tournament.vodCount ?? 0) > 0,
		badges: tournament.badges,
		trophyId: tournament.trophyId,
		venue: tournament.venueCountryCode
			? {
					city: tournament.venueCity,
					countryCode: tournament.venueCountryCode,
				}
			: null,
		firstPlacers,
	};
}

type FirstPlacerRow = TournamentRepository.ForShowcase["firstPlacers"][number];

function resolveFirstPlacers(
	tournament: TournamentRepository.ForShowcase,
): ShowcaseCalendarEvent["firstPlacers"] {
	if (tournament.firstPlacers.length === 0) {
		return [];
	}

	const { bracketProgression } = tournament.settings;
	const hasGroupDivisions =
		Progression.isRoundRobinOnly(bracketProgression) &&
		tournament.firstPlacers.some((placer) => placer.div !== null);
	if (
		Progression.hasAbDivisionsFinals(bracketProgression) ||
		hasGroupDivisions
	) {
		return rowsByTeam(tournament.firstPlacers)
			.map((rows) => buildFirstPlacerEntry(rows, { withMembers: false }))
			.sort((a, b) => (a.div ?? "").localeCompare(b.div ?? ""));
	}

	const winnerRows = winnersOfHighestDivision(tournament);
	const winnerRowsByTeam = rowsByTeam(winnerRows);
	if (winnerRowsByTeam.length > 1) {
		return winnerRowsByTeam.map((rows) =>
			buildFirstPlacerEntry(rows, { withMembers: false }),
		);
	}

	return [buildFirstPlacerEntry(winnerRows, { withMembers: true })];
}

function rowsByTeam(rows: FirstPlacerRow[]) {
	return Object.values(R.groupBy(rows, (row) => row.tournamentTeamId));
}

function winnersOfHighestDivision(
	tournament: TournamentRepository.ForShowcase,
): FirstPlacerRow[] {
	if (tournament.firstPlacers.every((p) => p.div === null)) {
		return tournament.firstPlacers;
	}

	const highestDivName = getBracketProgressionLabel(
		0,
		tournament.settings.bracketProgression,
	);
	const highestDivWinners = tournament.firstPlacers.filter(
		(p) => p.div === highestDivName,
	);

	return highestDivWinners.length > 0
		? highestDivWinners
		: tournament.firstPlacers;
}

function buildFirstPlacerEntry(
	rows: FirstPlacerRow[],
	{ withMembers }: { withMembers: boolean },
): ShowcaseCalendarEvent["firstPlacers"][number] {
	const first = rows[0];
	const { shown, hiddenCount } = truncateWithOverflow(
		withMembers ? rows : [],
		MEMBERS_TO_SHOW,
	);
	const members = shown.map((row) => ({
		customUrl: row.customUrl,
		avatar: row.avatar,
		id: row.id,
		username: row.username,
		country: row.country,
	}));

	return {
		teamName: first.teamName,
		logoUrl: first.teamLogoUrl ?? first.pickupAvatarUrl,
		div: first.div,
		members,
		notShownMembersCount: hiddenCount,
	};
}

function databaseTimestampWeekFromNow() {
	const now = new Date();

	now.setDate(now.getDate() + 7);

	return dateToDatabaseTimestamp(now);
}

function databaseTimestampThreeDaysAgo() {
	const now = new Date();

	now.setDate(now.getDate() - 3);

	return dateToDatabaseTimestamp(now);
}

function databaseTimestampSixHoursAgo() {
	const now = new Date();

	now.setHours(now.getHours() - 6);

	return dateToDatabaseTimestamp(now);
}

const TIER_BONUS_PER_STEP = 5;
function showcaseScore(tournament: ShowcaseCalendarEvent): number {
	const tierBonus =
		typeof tournament.tier === "number"
			? (10 - tournament.tier) * TIER_BONUS_PER_STEP
			: 0;

	return tournament.teamsCount + tierBonus;
}
