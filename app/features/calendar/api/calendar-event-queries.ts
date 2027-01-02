import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as Badges from "~/features/badges/core/Badges.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import {
	isTournamentVisible,
	tournamentData,
} from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import {
	requirePermission,
	requireRole,
} from "~/modules/permissions/guards.server";
import { hasPermission } from "~/modules/permissions/utils";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import { redirect } from "~/utils/http";
import { notFound, notFoundIfNullish } from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import * as CalendarRepository from "../CalendarRepository.server";
import type { calendarNewSearchParams } from "../calendar-search-params";
import * as EventOrganizations from "../core/EventOrganizations.server";

export type CalendarEventData = Awaited<ReturnType<typeof calendarEvent>>;

export type EventResultsFormData = Awaited<ReturnType<typeof eventResultsForm>>;

export type EventFormData = Awaited<ReturnType<typeof eventForm>>;

/**
 * The calendar event of `/calendar/:id` with its map pool, badge prizes and reported results. An event that is a
 * tournament redirects to the tournament's page.
 */
export const calendarEvent = query(async (eventId: string) => {
	"use server";

	const event = notFoundIfNullish(
		await CalendarRepository.findById(parsedId(eventId), {
			includeMapPool: true,
			includeBadgePrizes: true,
		}),
	);

	if (event.tournamentId) {
		throw redirect(
			tournamentLandingPage({
				tournamentId: event.tournamentId,
				status: event.tournamentStatus,
			}),
		);
	}

	return {
		event,
		results: await CalendarRepository.findResultsByEventId(event.eventId),
	};
}, "calendarEvent");

/** What the report winners form of `/calendar/:id/report-winners` starts from: the results reported so far. */
export const eventResultsForm = query(async (eventId: string) => {
	"use server";

	const event = notFoundIfNullish(
		await CalendarRepository.findById(parsedId(eventId)),
	);

	requirePermission(event, "REPORT_WINNERS");

	return {
		eventId: event.eventId,
		name: event.name,
		participantCount: event.participantCount,
		winners: await CalendarRepository.findResultsByEventId(event.eventId),
	};
}, "eventResultsForm");

/**
 * What the event form of `/calendar/new` offers the viewer: the event they edit or copy (a tournament of theirs),
 * the organizations, badges and trophies they can attach and their recent tournaments to copy from. Editing a
 * tournament that has started redirects to its brackets.
 */
export const eventForm = query(
	async ({
		eventId,
		copyEventId,
		tournament,
	}: SearchParamsValues<typeof calendarNewSearchParams.shape>) => {
		"use server";

		const user = requireUser();
		requireRole("CALENDAR_EVENT_ADDER");

		const eventToEdit = await eventWithTournament(eventId, {
			// only its editors get the event below, they can preview a logo pending moderation
			includeUnvalidatedLogo: true,
		});
		const canEditEvent = (() => {
			if (!eventToEdit) return false;
			if (eventToEdit.tournament) {
				return hasPermission(
					eventToEdit.tournament.ctx,
					"EDIT_EVENT_INFO",
					user,
				);
			}

			return hasPermission(eventToEdit, "EDIT", user);
		})();
		const editableEvent = canEditEvent ? eventToEdit : undefined;

		// no editing tournament after the start
		if (
			editableEvent?.tournament?.data.stage &&
			editableEvent.tournament.data.stage.length > 0
		) {
			throw redirect(
				tournamentBracketsPage({
					tournamentId: editableEvent.tournament.ctx.id,
				}),
			);
		}

		const badgeOptions = await Badges.attachable({
			managerIds: [user.id],
			attached: editableEvent?.badgePrizes ?? [],
		});

		const organizations = (
			await EventOrganizations.findValid(
				user.id,
				user.roles.includes("TOURNAMENT_ADDER"),
			)
		).concat(
			editableEvent?.tournament?.ctx.organization
				? editableEvent.tournament.ctx.organization
				: [],
		);

		const canAddTournaments = organizations.length > 0;

		const eventToCopyCandidate =
			canAddTournaments && !editableEvent
				? await eventWithTournament(copyEventId)
				: undefined;
		const eventToCopyRaw =
			eventToCopyCandidate?.tournament &&
			!isTournamentVisible({ ctx: eventToCopyCandidate.tournament.ctx, user })
				? undefined
				: eventToCopyCandidate;

		const validOrganizationIds = organizations.flatMap((org) =>
			typeof org === "string" ? [] : [org.id],
		);

		const trophies =
			await TrophyRepository.findByOrganizationIds(validOrganizationIds);

		const eventToCopy = eventToCopyRaw
			? {
					...withFormTournament(eventToCopyRaw),
					organization:
						eventToCopyRaw.organization &&
						validOrganizationIds.includes(eventToCopyRaw.organization.id)
							? eventToCopyRaw.organization
							: null,
					// saving accepts only the logo of a copied tournament, see `findAvatarImgIds`
					logoUrl: eventToCopyRaw.tournament ? eventToCopyRaw.logoUrl : null,
					badgePrizes: eventToCopyRaw.badgePrizes?.filter((badge) =>
						badgeOptions.some((option) => option.id === badge.id),
					),
					trophy: eventToCopyRaw.trophy
						? trophies.some((t) => t.id === eventToCopyRaw.trophy?.id)
							? eventToCopyRaw.trophy
							: null
						: null,
				}
			: undefined;

		return {
			isAddingTournament: Boolean(
				tournament || copyEventId !== null || editableEvent?.tournament,
			),
			badgeOptions,
			eventToEdit: editableEvent
				? withFormTournament(editableEvent)
				: undefined,
			eventToCopy,
			recentTournaments:
				canAddTournaments && !editableEvent
					? await CalendarRepository.findRecentTournamentsByOrganizerUserId(
							user.id,
						)
					: undefined,
			organizations,
			trophies,
		};
	},
	"eventForm",
);

async function eventWithTournament(
	eventId: number | null,
	{ includeUnvalidatedLogo = false } = {},
) {
	const event =
		eventId === null
			? undefined
			: await CalendarRepository.findById(eventId, {
					includeMapPool: true,
					includeBadgePrizes: true,
					includeTrophy: true,
					includeUnvalidatedLogo,
				});

	if (!event) return;

	if (!event.tournamentId) {
		return {
			...event,
			tournament: null,
			rules: null,
			teamsHavePickedMaps: false,
		};
	}

	const eventTournament = await tournamentData(event.tournamentId);

	return {
		...event,
		tournament: eventTournament,
		rules: await TournamentRepository.findRulesById(event.tournamentId),
		teamsHavePickedMaps:
			eventTournament?.ctx.teams.some((team) => team.hasMapPool) ?? false,
	};
}

/** The whole tournament is large and partly for its staff only. */
function withFormTournament(
	event: NonNullable<Awaited<ReturnType<typeof eventWithTournament>>>,
) {
	return {
		...event,
		tournament: event.tournament
			? {
					ctx: R.pick(event.tournament.ctx, ["settings", "startsAt"]),
				}
			: null,
	};
}

function parsedId(value: string) {
	const parsed = v.safeParse(id, value);

	return parsed.success ? parsed.output : notFound();
}
