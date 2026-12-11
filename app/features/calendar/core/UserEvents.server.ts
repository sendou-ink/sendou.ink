/**
 * A user's upcoming events (tournaments, scrims, team events, league sets,
 * lobbies...) as listed on the events page, in the sidebar and in their personal calendar feed.
 */
import { addDays, subHours } from "date-fns";
import { href } from "react-router";
import * as R from "remeda";
import * as AvailabilityRepository from "~/features/availability/AvailabilityRepository.server";
import type { ShowcaseCalendarEvent } from "~/features/calendar/calendar-types";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import type { SidebarScrim } from "~/features/scrims/ScrimPostRepository.server";
import * as ScrimPostRepository from "~/features/scrims/ScrimPostRepository.server";
import { scrimsSearchParams } from "~/features/scrims/scrims-search-params";
import * as SavedCalendarEventRepository from "~/features/tournament/SavedCalendarEventRepository.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import type { CommonUser } from "~/utils/kysely.server";
import {
	LOBBIES_ICON_URL,
	lobbyPage,
	navIconUrl,
	SCRIMS_ICON_URL,
	teamSchedulePage,
	tournamentMatchPage,
} from "~/utils/urls";
import type { ViewFilter } from "../calendar-search-params";

export type SidebarEvent = {
	id: number;
	name: string;
	url: string;
	logoUrl: string | null;
	/** Whose avatar the event shows instead of a logo of its own. */
	user: CommonUser | null;
	startsAt: number;
	/** Only for events with a set end, others last an unknown time. */
	endsAt?: number;
	type: "tournament" | "scrim" | "teamEvent" | "leagueMatch" | "lobby";
	scrimStatus?: "booked" | "looking" | "requestPending";
};

type ByCategory = Record<ViewFilter, Array<SidebarEvent>>;

type OwnEvents = Omit<ByCategory, "organization">;

const TEAM_EVENT_WINDOW_DAYS = 14;
const UPCOMING_LOBBY_WINDOW_DAYS = 14;
/** A league set already started counts as an event for an hour, its players may still be looking for the page. */
const LEAGUE_MATCH_STARTED_GRACE_HOURS = 1;
const TEAM_ICON_URL = `${navIconUrl("t")}.avif`;

/** The user's own upcoming events split into the views of the events page (all but their organizations' tournaments), each sorted by start time. */
export async function own(userId: number): Promise<OwnEvents> {
	const tournamentsData = await ShowcaseTournaments.upcomingOfUser(userId);
	const scrimsData = await ScrimPostRepository.findUserScrims(userId);
	const savedTournaments =
		await SavedCalendarEventRepository.findAllUpcomingByUserId(userId);
	const teamEvents = await findUpcomingTeamEvents(userId);
	const leagueMatches = await findUpcomingLeagueMatches(userId);
	const lobbies = await findUpcomingLobbies(userId);

	return {
		registered: sortByStart([
			...tournamentsData.participatingFor.map(tournamentToSidebarEvent),
			...leagueMatches.map(leagueMatchToSidebarEvent),
			...lobbies.map(lobbyToSidebarEvent),
		]),
		hosting: sortByStart(
			tournamentsData.organizingFor.map(tournamentToSidebarEvent),
		),
		scrims: sortByStart(scrimsData.map(scrimToSidebarEvent)),
		team: teamEvents.map(teamEventToSidebarEvent),
		saved: sortByStart(savedTournaments.map(tournamentToSidebarEvent)),
	};
}

/** The user's upcoming events split into the views of the events page, each sorted by start time. */
export async function byCategory(userId: number): Promise<ByCategory> {
	return {
		...(await own(userId)),
		organization: await organizationTournaments(userId),
	};
}

/**
 * The user's own events as one list sorted by start time, an event in several views included once.
 * Scrim posts not yet booked are left out unless `unbookedScrims` is set.
 */
export function flatten(
	events: OwnEvents,
	{ unbookedScrims }: { unbookedScrims: boolean },
): Array<SidebarEvent> {
	return sortByStart(
		R.uniqueBy(
			[
				...events.registered,
				...events.hosting,
				...events.scrims.filter(
					(event) => unbookedScrims || event.scrimStatus === "booked",
				),
				...events.team,
				...events.saved,
			],
			(event) => `${event.type}-${event.id}`,
		),
	);
}

async function organizationTournaments(userId: number) {
	const upcomingTournaments = await ShowcaseTournaments.upcomingTournaments();
	const userOrganizations =
		await TournamentOrganizationRepository.findByUserId(userId);

	const userOrganizationIds = new Set(userOrganizations.map((org) => org.id));

	return sortByStart(
		upcomingTournaments
			.filter(
				(tournament) =>
					!tournament.hidden &&
					tournament.organizationId !== null &&
					userOrganizationIds.has(tournament.organizationId),
			)
			.map(tournamentToSidebarEvent),
	);
}

function sortByStart(events: Array<SidebarEvent>) {
	return events.sort((a, b) => a.startsAt - b.startsAt);
}

/** Ongoing team events and those starting within two weeks. */
function findUpcomingTeamEvents(userId: number) {
	const now = new Date();

	return AvailabilityRepository.findAllUpcomingTeamEventsByUserId({
		userId,
		startsAt: dateToDatabaseTimestamp(now),
		endsAt: dateToDatabaseTimestamp(addDays(now, TEAM_EVENT_WINDOW_DAYS)),
	});
}

/** The user's league sets agreed to be played within two weeks, ongoing ones included. */
function findUpcomingLeagueMatches(userId: number) {
	const now = new Date();

	return TournamentMatchRepository.findScheduledByUserId({
		userId,
		startsAt: dateToDatabaseTimestamp(
			subHours(now, LEAGUE_MATCH_STARTED_GRACE_HOURS),
		),
		endsAt: dateToDatabaseTimestamp(addDays(now, TEAM_EVENT_WINDOW_DAYS)),
	});
}

/** Unended lobbies the user signed up for (or hosts), running or starting within the window. */
function findUpcomingLobbies(userId: number) {
	return LobbyRepository.findAllUpcomingByUserId({
		userId,
		startsBefore: dateToDatabaseTimestamp(
			addDays(new Date(), UPCOMING_LOBBY_WINDOW_DAYS),
		),
	});
}

function tournamentToSidebarEvent(t: ShowcaseCalendarEvent): SidebarEvent {
	return {
		id: t.id,
		name: t.name,
		url: t.url,
		logoUrl: t.logoUrl,
		user: null,
		startsAt: t.startsAt,
		type: "tournament" as const,
	};
}

type UpcomingLeagueMatch = Awaited<
	ReturnType<typeof TournamentMatchRepository.findScheduledByUserId>
>[number];

function leagueMatchToSidebarEvent(match: UpcomingLeagueMatch): SidebarEvent {
	return {
		id: match.id,
		name: `${match.ownTeamName} vs. ${match.opponentTeamName}`,
		url: tournamentMatchPage({
			tournamentId: match.tournamentId,
			matchId: match.id,
		}),
		logoUrl: match.logoUrl,
		user: null,
		startsAt: match.scheduledAt,
		type: "leagueMatch" as const,
	};
}

type UpcomingTeamEvent = Awaited<
	ReturnType<typeof AvailabilityRepository.findAllUpcomingTeamEventsByUserId>
>[number];

function teamEventToSidebarEvent(event: UpcomingTeamEvent): SidebarEvent {
	return {
		id: event.id,
		name: event.name,
		url: teamSchedulePage(event.teamCustomUrl),
		logoUrl: event.teamAvatarUrl ?? TEAM_ICON_URL,
		user: null,
		startsAt: event.startsAt,
		endsAt: event.endsAt,
		type: "teamEvent" as const,
	};
}

function lobbyToSidebarEvent(lobby: {
	id: number;
	name: string;
	startsAt: number;
}): SidebarEvent {
	return {
		id: lobby.id,
		name: lobby.name,
		url: lobbyPage(lobby.id),
		logoUrl: LOBBIES_ICON_URL,
		user: null,
		startsAt: lobby.startsAt,
		type: "lobby" as const,
	};
}

function scrimToSidebarEvent(s: SidebarScrim): SidebarEvent {
	return {
		id: s.id,
		name: s.opponentName ?? "Scrim",
		url:
			s.status === "booked"
				? href("/scrims/:id", { id: String(s.id) })
				: s.status === "requestPending"
					? scrimsSearchParams.href(href("/scrims"), {
							pendingRequestPostId: s.id,
						})
					: href("/scrims"),
		// an opponent without a team is shown by their owner's avatar instead
		logoUrl: s.opponentAvatarUrl ?? (s.opponentUser ? null : SCRIMS_ICON_URL),
		user: s.opponentUser,
		startsAt: s.startsAt,
		type: "scrim" as const,
		scrimStatus: s.status,
	};
}
