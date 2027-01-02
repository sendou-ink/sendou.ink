"use server";

import { redirect } from "@solidjs/web";
import * as Badges from "~/features/badges/core/Badges.server";
import * as frontPageQueries from "~/features/front-page/api/front-page-queries";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as rootQueries from "~/features/layout/api/root-queries";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { notify } from "~/features/notifications/core/notify.server";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import {
	clearTournamentDataCache,
	requireVisibleTournament,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as organizationQueries from "~/features/tournament-organization/api/organization-queries";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { resolveImageFields } from "~/form/parse.server";
import {
	requirePermission,
	requireRole,
} from "~/modules/permissions/guards.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import {
	badRequestIfFalsy,
	forbidden,
	notFoundIfNullish,
} from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import { pathnameFromPotentialURL } from "~/utils/strings";
import { errorToast, errorToastIfFalsy } from "~/utils/toasts.server";
import {
	CALENDAR_PAGE,
	calendarEventPage,
	tournamentInfoPage,
} from "~/utils/urls";
import * as CalendarRepository from "../CalendarRepository.server";
import { CALENDAR_EVENT } from "../calendar-constants";
import {
	calendarNewSchema,
	customTeamPickPool,
	teamPickSettingsFromFormValues,
	venueFromFormValues,
} from "../calendar-new-schemas";
import { formValuesToInputBrackets } from "../calendar-progression-form";
import { reportWinnersFormSchema } from "../calendar-report-winners-schemas";
import type { CalendarEventTag } from "../calendar-types";
import * as CalendarEvent from "../core/CalendarEvent";
import * as EventOrganizations from "../core/EventOrganizations.server";
import * as queries from "./calendar-event-queries";
import * as calendarQueries from "./calendar-queries";
import * as eventsQueries from "./events-queries";

/** Where an event or tournament is listed, its organization included, and the event form, which loads it and offers recent tournaments to copy. */
const LISTED_EVENTS_KEYS = [
	calendarQueries.calendarWeek.key,
	calendarQueries.lanMap.key,
	queries.eventForm.key,
	organizationQueries.organizationEvents.key,
	organizationQueries.organizationSeries.key,
];

/** Where a tournament is listed: also among its organizers' own events and on the front page. */
const LISTED_TOURNAMENTS_KEYS = [
	...LISTED_EVENTS_KEYS,
	eventsQueries.userEvents.key,
	rootQueries.layoutData.key,
	frontPageQueries.showcaseTournaments.key,
];

/** Adds the calendar event or tournament of the event form, or saves the edits of the one it edits, and goes to its page. */
export const saveEvent = defineFormMutation(
	calendarNewSchema,
	async (values, { user }) => {
		const isAddingTournament = values.toToolsEnabled;
		const isTournamentAdder = user.roles.includes("TOURNAMENT_ADDER");
		const organizationId = values.organizationId
			? Number(values.organizationId)
			: null;

		const eventToEdit = values.eventToEditId
			? badRequestIfFalsy(
					await CalendarRepository.findById(values.eventToEditId, {
						includeBadgePrizes: true,
					}),
				)
			: null;

		const isKeepingCurrentOrganization =
			eventToEdit !== null &&
			(eventToEdit.organization?.id ?? null) === organizationId;

		if (!isKeepingCurrentOrganization && organizationId) {
			await validateOrganization({
				userId: user.id,
				organizationId,
				isTournamentAdder,
			});
		} else if (!isKeepingCurrentOrganization) {
			requireRole(
				isAddingTournament ? "TOURNAMENT_ADDER" : "CALENDAR_EVENT_ADDER",
			);
		}

		if (values.trophyId) {
			const isAwardable =
				organizationId !== null &&
				(await TrophyRepository.isAwardableByOrganization({
					trophyId: values.trophyId,
					organizationId,
				}));
			if (!isAwardable) {
				errorToast("Trophy does not belong to the selected organization");
			}
		}

		const tournamentToEdit = eventToEdit?.tournamentId
			? await tournamentFromDB(eventToEdit.tournamentId)
			: null;
		if (tournamentToEdit) {
			errorToastIfFalsy(
				!tournamentToEdit.hasStarted,
				"Tournament has already started",
			);
			errorToastIfFalsy(
				tournamentToEdit.canEditEventInfo(user),
				"Not authorized",
			);
		} else if (eventToEdit) {
			requirePermission(eventToEdit, "EDIT");
		}

		if (values.tournamentToCopyId) {
			await requireVisibleTournament(values.tournamentToCopyId);
		}

		const isTournament = eventToEdit
			? eventToEdit.tournamentId !== null
			: isAddingTournament;
		const data = await resolveImageFields({
			schema: calendarNewSchema,
			data: values,
			autoValidate: isTournament,
			isCurrentImgId: async (imgId) =>
				(
					await CalendarRepository.findAvatarImgIds({
						eventId: values.eventToEditId,
						tournamentId: values.tournamentToCopyId,
					})
				).includes(imgId),
		});

		const attachableBadgeIds = new Set(
			(
				await Badges.attachable({
					managerIds: [user.id],
					attached: eventToEdit?.badgePrizes ?? [],
				})
			).map((badge) => badge.id),
		);

		if (tournamentToEdit) {
			errorToastIfFalsy(
				data.isLan === tournamentToEdit.isLan,
				"A tournament can't switch between LAN and online after it's created",
			);
		}
		const venue = venueFromFormValues(data);

		const dates =
			isAddingTournament && data.startTime ? [data.startTime] : data.date;
		const startTimes = dates.map((date) => dateToDatabaseTimestamp(date));
		const commonArgs = {
			authorId: user.id,
			organizationId,
			name: data.name,
			description: data.description,
			rules: data.rules,
			startTimes,
			bracketUrl: data.bracketUrl || "https://sendou.ink",
			discordInviteCode: data.discordInviteCode
				? pathnameFromPotentialURL(data.discordInviteCode)
				: data.discordInviteCode,
			tags: sortedTagsOrNull(
				isAddingTournament
					? data.tags.filter((tag) => !CalendarEvent.isVersusTag(tag))
					: data.tags,
			),
			badges: data.trophyId
				? []
				: data.badges.filter((badge) => attachableBadgeIds.has(badge)),
			trophyId: data.trophyId ?? null,
			venue,
			// resolved by resolveImageFields from the `image()` field
			avatarImgId: data.avatarImgId ?? undefined,
			toToolsEnabled: data.toToolsEnabled,
			mapPickingStyle: data.mapPickingStyle,
			teamPick:
				isAddingTournament && data.mapPickingStyle === "AUTO"
					? teamPickSettingsFromFormValues(data)
					: undefined,
			bracketProgression: bracketProgressionFromFormData(data),
			minMembersPerTeam: Number(data.minMembersPerTeam),
			maxMembersPerTeam:
				data.minMembersPerTeam === "4" && data.maxMembersPerTeam
					? data.maxMembersPerTeam
					: undefined,
			isRanked: data.isRanked,
			isTest: data.isTest,
			isLeague: data.isLeague,
			isDraft: data.isDraft,
			isInvitational: data.isInvitational,
			enableSubs: data.enableSubs,
			requireInGameNames: data.requireInGameNames,
			autonomousSubs: data.autonomousSubs,
			helpdesk: {
				enabled: data.helpdeskEnabled,
				readBeforeAsking: data.helpdeskReadBeforeAsking,
			},
			tournamentToCopyId: data.tournamentToCopyId,
			regClosesAt:
				isAddingTournament && !data.isInvitational && data.regClosesAt
					? dateToDatabaseTimestamp(data.regClosesAt)
					: undefined,
		};
		errorToastIfFalsy(
			!commonArgs.toToolsEnabled || commonArgs.bracketProgression,
			"Bracket progression must be set for tournaments",
		);

		const deserializedMaps = (() => {
			if (!isAddingTournament || data.mapPickingStyle === "TO") {
				return data.pool ? MapPool.toDbList(data.pool) : undefined;
			}

			return data.teamPickPool === "CUSTOM" ? customTeamPickPool(data) : [];
		})();

		if (eventToEdit) {
			// once published, a tournament can't be flipped back to draft
			if (tournamentToEdit && !tournamentToEdit.isDraft) {
				commonArgs.isDraft = false;
			}

			await CalendarRepository.update({
				eventId: eventToEdit.eventId,
				mapPoolMaps: deserializedMaps,
				...commonArgs,
			});

			if (eventToEdit.tournamentId) {
				clearTournamentDataCache(eventToEdit.tournamentId);
				ShowcaseTournaments.clearParticipationInfoMap();
				ShowcaseTournaments.clearCachedTournaments();
			}

			return eventSaved(eventToEdit);
		}

		const { eventId: createdEventId, tournamentId: createdTournamentId } =
			await CalendarRepository.insert({
				mapPoolMaps: deserializedMaps,
				isFullTournament: data.toToolsEnabled,
				...commonArgs,
			});

		if (createdTournamentId) {
			clearTournamentDataCache(createdTournamentId);
			ShowcaseTournaments.clearParticipationInfoMap();
			ShowcaseTournaments.clearCachedTournaments();

			if (data.isTest) {
				notify({
					notification: {
						type: "TO_TEST_CREATED",
						meta: {
							tournamentName: data.name,
							tournamentId: createdTournamentId,
						},
					},
					defaultSeenUserIds: [user.id],
					userIds: [user.id],
				});
			}
		}

		return eventSaved({
			eventId: createdEventId,
			tournamentId: createdTournamentId ?? null,
		});
	},
);

/** Deletes a calendar event, or a tournament that hasn't started, and goes to the calendar. */
export const deleteEvent = defineMutation(id, async (eventId, { user }) => {
	const event = notFoundIfNullish(await CalendarRepository.findById(eventId));

	if (event.tournamentId) {
		const tournament = await tournamentFromDB(event.tournamentId);

		if (!tournament.canEditEventInfo(user)) {
			forbidden();
		}

		errorToastIfFalsy(!tournament.hasStarted, "Tournament has already started");
	} else {
		requirePermission(event, "DELETE");
	}

	await CalendarRepository.deleteById(event.eventId);

	if (event.tournamentId) {
		clearTournamentDataCache(event.tournamentId);
		ShowcaseTournaments.clearParticipationInfoMap();
		ShowcaseTournaments.clearCachedTournaments();
	}

	return redirect(CALENDAR_PAGE, {
		revalidate: event.tournamentId
			? LISTED_TOURNAMENTS_KEYS
			: LISTED_EVENTS_KEYS,
	});
});

/** Saves the results of a calendar event, replacing the ones reported before, and goes to its page. */
export const reportWinners = defineFormMutation(
	reportWinnersFormSchema,
	async ({ eventId, participantCount, teams }) => {
		const event = notFoundIfNullish(await CalendarRepository.findById(eventId));
		requirePermission(event, "REPORT_WINNERS");

		await CalendarRepository.upsertReportedScores({
			eventId,
			participantCount,
			results: teams,
		});

		return redirect(calendarEventPage(eventId), {
			revalidate: [queries.calendarEvent.key],
		});
	},
);

function eventSaved(event: { eventId: number; tournamentId: number | null }) {
	if (event.tournamentId) {
		// where `/to/:id` would redirect a tournament that hasn't started: its query's redirect can't fold into this response
		return redirect(tournamentInfoPage(event.tournamentId), {
			revalidate: [
				tournamentQueries.tournamentRules.key,
				...LISTED_TOURNAMENTS_KEYS,
			],
		});
	}

	return redirect(calendarEventPage(event.eventId), {
		revalidate: [queries.calendarEvent.key, ...LISTED_EVENTS_KEYS],
	});
}

function sortedTagsOrNull(tags: Array<CalendarEventTag>) {
	if (tags.length === 0) return null;

	return tags.toSorted(
		(a, b) => CALENDAR_EVENT.TAGS.indexOf(a) - CALENDAR_EVENT.TAGS.indexOf(b),
	);
}

/** Bracket progression from the `brackets` + `progression` fields, already validated by the schema's refine. */
function bracketProgressionFromFormData(data: {
	toToolsEnabled: boolean;
	startTime?: Date | null;
	brackets: Parameters<typeof formValuesToInputBrackets>[0];
	progression: Parameters<typeof formValuesToInputBrackets>[1];
}) {
	if (!data.toToolsEnabled || data.brackets.length === 0) return null;

	const validated = Progression.validatedBrackets(
		formValuesToInputBrackets(data.brackets, data.progression, {
			tournamentStartTime: data.startTime ?? undefined,
		}),
	);

	return Progression.isBrackets(validated) ? validated : null;
}

/** The user may create a tournament in this organization. */
async function validateOrganization({
	userId,
	organizationId,
	isTournamentAdder,
}: {
	userId: number;
	organizationId: number;
	isTournamentAdder: boolean;
}) {
	const orgs = await EventOrganizations.findValid(userId, isTournamentAdder);

	const isValid = orgs.some(
		(org) => typeof org !== "string" && org.id === organizationId,
	);

	if (!isValid) errorToast("Not authorized to add event for this organization");
}
