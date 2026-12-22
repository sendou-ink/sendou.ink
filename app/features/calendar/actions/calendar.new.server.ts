import { redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import * as Badges from "~/features/badges/core/Badges.server";
import * as CalendarRepository from "~/features/calendar/CalendarRepository.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { notify } from "~/features/notifications/core/notify.server";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import {
	clearTournamentDataCache,
	requireVisibleTournament,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import { defineAction } from "~/form/define-action.server";
import {
	requirePermission,
	requireRole,
} from "~/modules/permissions/guards.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import {
	badRequestIfFalsy,
	errorToast,
	errorToastIfFalsy,
} from "~/utils/remix.server";
import { pathnameFromPotentialURL } from "~/utils/strings";
import { calendarEventPage } from "~/utils/urls";
import { CALENDAR_EVENT } from "../calendar-constants";
import {
	calendarNewSchema,
	customTeamPickPool,
	teamPickSettingsFromFormValues,
	venueFromFormValues,
} from "../calendar-new-schemas";
import { formValuesToInputBrackets } from "../calendar-progression-form";
import type { CalendarEventTag } from "../calendar-types";
import * as CalendarEvent from "../core/CalendarEvent";
import { findValidOrganizations } from "../loaders/calendar.new.server";

export const action = defineAction(
	{ body: calendarNewSchema },
	async ({ body, resolveImages }) => {
		const user = requireUser();

		const isAddingTournament = body.toToolsEnabled;
		const isTournamentAdder = user.roles.includes("TOURNAMENT_ADDER");
		const organizationId = body.organizationId
			? Number(body.organizationId)
			: null;

		const eventToEdit = body.eventToEditId
			? badRequestIfFalsy(
					await CalendarRepository.findById(body.eventToEditId, {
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

		if (body.trophyId) {
			const isAwardable =
				organizationId !== null &&
				(await TrophyRepository.isAwardableByOrganization({
					trophyId: body.trophyId,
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

		if (body.tournamentToCopyId) {
			await requireVisibleTournament(body.tournamentToCopyId);
		}

		const data = await resolveImages({
			isCurrentImgId: async (imgId) =>
				(
					await CalendarRepository.findAvatarImgIds({
						eventId: body.eventToEditId,
						tournamentId: body.tournamentToCopyId,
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
			// resolved by resolveImages from the `image()` field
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
			}

			throw redirect(calendarEventPage(eventToEdit.eventId));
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

		throw redirect(calendarEventPage(createdEventId));
	},
);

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
	const orgs = await findValidOrganizations(userId, isTournamentAdder);

	const isValid = orgs.some(
		(org) => typeof org !== "string" && org.id === organizationId,
	);

	if (!isValid) errorToast("Not authorized to add event for this organization");
}
