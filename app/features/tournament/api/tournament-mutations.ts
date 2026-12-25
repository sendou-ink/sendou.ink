"use server";

import { redirect, reload } from "@solidjs/web";
import * as R from "remeda";
import { OWN_EVENTS_KEYS } from "~/features/availability/api/schedule-queries";
import * as calendarQueries from "~/features/calendar/api/calendar-queries";
import * as eventsQueries from "~/features/calendar/api/events-queries";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as frontPageQueries from "~/features/front-page/api/front-page-queries";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as rootQueries from "~/features/layout/api/root-queries";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getMemberRoleType } from "~/features/team/team-utils";
import { tournamentLandingPage } from "~/features/tournament/tournament-urls";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	notifyTournamentStatusChanged,
	requireVisibleTournament,
	tournamentFromParams,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import {
	tournamentChannel,
	tournamentTeamChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentLFGChannel } from "~/features/tournament-lfg/tournament-lfg-utils";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { resolveImageFields } from "~/form/parse.server";
import { logger } from "~/utils/logger";
import {
	errorToastIfFalsy,
	notFoundIfNullish,
	successToast,
} from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { toDBBoolean } from "~/utils/sql";
import { assertUnreachable } from "~/utils/types";
import { tournamentRegisterPage } from "~/utils/urls";
import * as PendingCheckIns from "../core/PendingCheckIns.server";
import * as TeamEligibility from "../core/TeamEligibility.server";
import * as TeamJoin from "../core/TeamJoin.server";
import * as TeamPick from "../core/TeamPick";
import * as SavedCalendarEventRepository from "../SavedCalendarEventRepository.server";
import * as TournamentTeamRepository from "../TournamentTeamRepository.server";
import { TOURNAMENT } from "../tournament-constants";
import { registerTeamFormSchema } from "../tournament-register-schemas";
import {
	addTeamPlayersSchema,
	joinTeamSchema,
	tournamentUserSchema,
	updateMapPoolSchema,
} from "../tournament-schemas";
import { validateCanJoinTeam } from "../tournament-utils";
import { tournamentTeamNameTaken } from "../tournament-utils.server";
import * as queries from "./tournament-queries";

/** What a change to a team's registration refreshes: the tournament, its teams' rosters and where their count is listed. */
const REGISTRATION_KEYS = [
	...queries.TOURNAMENT_LAYOUT_KEYS,
	...queries.TOURNAMENT_ROSTER_KEYS,
	calendarQueries.calendarWeek.key,
	frontPageQueries.showcaseTournaments.key,
];

/** Where the tournaments the user saved show. */
const SAVED_TOURNAMENTS_KEYS = [
	queries.tournamentInfo.key,
	eventsQueries.userEvents.key,
	rootQueries.layoutData.key,
];

/** Saves the tournament to the user's calendar, up to `TOURNAMENT.MAX_SAVED_COUNT` upcoming ones. */
export const saveTournament = defineMutation(
	id,
	async (tournamentId, { user }) => {
		await requireVisibleTournament(tournamentId);

		const upcomingCount =
			await SavedCalendarEventRepository.countUpcomingByUserId(user.id);
		errorToastIfFalsy(
			upcomingCount < TOURNAMENT.MAX_SAVED_COUNT,
			"Maximum saved tournaments reached",
		);

		await SavedCalendarEventRepository.saveOwn(tournamentId);

		return reload({ revalidate: SAVED_TOURNAMENTS_KEYS });
	},
);

/** Removes the tournament from the user's calendar. */
export const unsaveTournament = defineMutation(
	id,
	async (tournamentId, { user }) => {
		await SavedCalendarEventRepository.unsaveByUserId({
			userId: user.id,
			tournamentId,
		});

		return reload({ revalidate: SAVED_TOURNAMENTS_KEYS });
	},
);

/**
 * Joins the team of the invite code, leaving the tournament's LFG pool, and goes to the register page, or to where
 * `/to/:id` leads once registration has closed (a sub joining a started tournament).
 */
export const joinTeam = defineMutation(
	joinTeamSchema,
	async ({ tournamentId, inviteCode }, { user }) => {
		const { tournament } = await tournamentFromParams(
			{ id: String(tournamentId) },
			{ for: "action" },
		);

		const leanTeam = notFoundIfNullish(
			await TournamentTeamRepository.findByInviteCode(inviteCode),
		);

		await TeamEligibility.requireEligible({ tournament, userId: user.id });

		const teamToJoin = tournament.ctx.teams.find(
			(team) => team.id === leanTeam.id,
		);
		const previousTeam = tournament.ctx.teams.find((team) =>
			team.memberUserIds.includes(user.id),
		);

		errorToastIfFalsy(
			!previousTeam,
			"Leave your current team before joining another",
		);

		errorToastIfFalsy(
			tournament.playersCanJoinTeams,
			tournament.hasStarted ? "Subs are not allowed" : "Registration is closed",
		);
		errorToastIfFalsy(teamToJoin, "Not team of this tournament");
		errorToastIfFalsy(
			validateCanJoinTeam({
				inviteCode,
				teamToJoin,
				userId: user.id,
				maxTeamSize: tournament.maxMembersPerTeam,
			}) === "VALID",
			"Cannot join this team or invite code is invalid",
		);

		const leftLfgUserIds = await TeamJoin.beforeJoin({
			userId: user.id,
			tournamentId,
		});
		const joinedUserIds = await TournamentTeamRepository.join({
			userId: user.id,
			newTeamId: teamToJoin.id,
			ignoreNotCheckedInTeams: tournament.hasStarted,
		});
		ChatSystemMessage.notifyRoomsChanged([
			...leftLfgUserIds,
			...(joinedUserIds ?? []),
		]);
		errorToastIfFalsy(
			joinedUserIds,
			"Leave your current team before joining another",
		);

		await TeamJoin.afterJoined({
			tournament,
			teamId: teamToJoin.id,
			userIds: [user.id],
		});

		clearTournamentDataCache(tournamentId);

		await notifyTournamentStatusChanged(tournamentId, [user.id]);

		ChatSystemMessage.send([
			{ channel: tournamentLFGChannel(tournamentId) },
			{ channel: tournamentChannel(tournamentId) },
			{
				channel: tournamentTeamChannel({ tournamentId, teamId: teamToJoin.id }),
			},
		]);

		return redirect(
			tournament.registrationOpen
				? tournamentRegisterPage(tournamentId)
				: tournamentLandingPage({
						tournamentId: tournament.ctx.id,
						status: tournament.status,
					}),
			{ revalidate: [...REGISTRATION_KEYS, ...OWN_EVENTS_KEYS] },
		);
	},
);

/**
 * Registers a new team with the user as its owner or saves the edits of the team they own: its name (or the
 * sendou.ink team it is linked to, whose name and logo it shows), its pickup logo and hosting preference.
 */
export const upsertTeam = defineFormMutation(
	registerTeamFormSchema,
	async (values, { user }) =>
		withRegistration(values.tournamentId, async ({ tournament, ownTeam }) => {
			const tournamentId = tournament.ctx.id;
			const linkedTeamId = values.teamId ? Number(values.teamId) : null;

			errorToastIfFalsy(
				!linkedTeamId ||
					(await TeamRepository.findAllByMemberUserId(user.id)).some(
						(team) => team.id === linkedTeamId,
					),
				"Team id does not match any of the teams you are in",
			);

			// linked teams source their name and logo from the sendou.ink team
			const name = linkedTeamId
				? (await TeamRepository.findById(linkedTeamId))?.name
				: values.pickUpName;
			errorToastIfFalsy(name, "Team not found");

			if (
				tournamentTeamNameTaken({
					tournament,
					name,
					exceptTournamentTeamId: ownTeam?.id,
				})
			) {
				return fieldErrors({
					[linkedTeamId ? "teamId" : "pickUpName"]:
						"forms:errors.regTeamNameTaken",
				});
			}

			if (ownTeam) {
				errorToastIfFalsy(
					tournament.registrationOpen || name === ownTeam.name,
					"Can't change team name after registration has closed",
				);
			} else {
				await TeamEligibility.requireEligible({
					tournament,
					userId: user.id,
				});

				errorToastIfFalsy(!tournament.isInvitational, "Event is invite only");
				errorToastIfFalsy(
					!tournament.teamMemberOfByUser(user),
					"You are already in a team that you aren't captain of",
				);
				errorToastIfFalsy(
					tournament.registrationOpen,
					"Registration is closed",
				);
			}

			// after the checks so a rejected request doesn't upload the logo
			const avatarImgId = linkedTeamId
				? null
				: (
						await resolveImageFields({
							schema: registerTeamFormSchema,
							data: values,
							isCurrentImgId: async (imgId) =>
								Boolean(ownTeam) &&
								(
									await tournamentTeamsFullCached({ tournamentId, user })
								).some(
									(team) =>
										team.id === ownTeam?.id && team.avatarImgId === imgId,
								),
						})
					).logo;

			if (ownTeam) {
				await TournamentTeamRepository.update({
					avatarImgId,
					team: {
						id: ownTeam.id,
						name,
						prefersNotToHost: toDBBoolean(values.prefersNotToHost),
						teamId: linkedTeamId,
					},
				});

				return { statusChangedUserIds: [] };
			}

			ChatSystemMessage.notifyRoomsChanged(
				await TeamJoin.beforeJoin({ userId: user.id, tournamentId }),
			);
			const createdTeam = await TournamentTeamRepository.insert({
				team: {
					name,
					prefersNotToHost: toDBBoolean(values.prefersNotToHost),
					teamId: linkedTeamId,
				},
				userId: user.id,
				tournamentId,
				avatarImgId,
			});
			errorToastIfFalsy(createdTeam, "You are already in a team");
			ChatSystemMessage.notifyRoomsChanged(createdTeam.roomsChangedUserIds);
			await TeamJoin.afterJoined({
				tournament,
				teamId: null,
				userIds: [user.id],
			});

			return { statusChangedUserIds: [user.id] };
		}),
);

/** Kicks a member from the team the user owns. */
export const deleteTeamMember = defineMutation(
	tournamentUserSchema,
	async ({ tournamentId, userId }, { user }) =>
		withRegistration(tournamentId, async ({ tournament, ownTeam }) => {
			errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
			errorToastIfFalsy(
				!tournament.isInvitational,
				"The organizer manages the roster of an invitational team",
			);
			errorToastIfFalsy(
				ownTeam.memberUserIds.includes(userId),
				"User is not in your team",
			);
			errorToastIfFalsy(userId !== user.id, "Can't kick yourself");

			// a full roster is a check-in condition, so kicking below it after checking in is not allowed
			errorToastIfFalsy(
				ownTeam.checkIns.length === 0 ||
					ownTeam.memberUserIds.length > tournament.minMembersPerTeam,
				"Can't kick a member after checking in",
			);

			await TournamentTeamRepository.leave({ teamId: ownTeam.id, userId });

			ShowcaseTournaments.removeFromCached({
				tournamentId,
				type: "participant",
				userId,
			});
			await ShowcaseTournaments.refreshCachedTournamentCounts(tournamentId);

			PendingCheckIns.clearCache();

			return { statusChangedUserIds: [userId] };
		}),
);

/** Leaves the team the user is a member of (but doesn't own), before checking in and while registration is open. */
export const leaveTeam = defineMutation(id, async (tournamentId, { user }) =>
	withRegistration(tournamentId, async ({ tournament, ownTeam }) => {
		errorToastIfFalsy(!ownTeam, "Can't leave a team as the owner");

		const teamMemberOf = tournament.teamMemberOfByUser(user);
		errorToastIfFalsy(teamMemberOf, "You are not in a team");
		errorToastIfFalsy(
			!(await TournamentTeamRepository.isOrganizerAddedMember({
				tournamentTeamId: teamMemberOf.id,
				userId: user.id,
			})),
			"You were added to the team by the organizer, contact the TO to leave the team",
		);
		errorToastIfFalsy(
			teamMemberOf.checkIns.length === 0,
			"You cannot leave after checking in",
		);
		errorToastIfFalsy(
			tournament.registrationOpen,
			"Registration has closed, contact the TO to leave the team",
		);

		await TournamentTeamRepository.leave({
			teamId: teamMemberOf.id,
			userId: user.id,
		});

		ShowcaseTournaments.removeFromCached({
			tournamentId,
			type: "participant",
			userId: user.id,
		});
		await ShowcaseTournaments.refreshCachedTournamentCounts(tournamentId);

		PendingCheckIns.clearCache();

		if (!tournament.isTest && !tournament.isDraft) {
			await notify({
				userIds: teamMemberOf.memberUserIds.filter(
					(memberUserId) => memberUserId !== user.id,
				),
				notification: {
					type: "TO_TEAM_MEMBER_LEFT",
					pictureUrl: teamMemberOf.logoUrl ?? tournament.ctx.logoUrl,
					meta: {
						tournamentId,
						tournamentName: tournament.ctx.name,
						teamName: teamMemberOf.name,
						leaverUsername: user.username,
					},
				},
			});
		}

		return { statusChangedUserIds: [user.id] };
	}),
);

/** Saves the maps the user's team picks from, in a tournament where teams pick their maps. */
export const updateMapPool = defineMutation(
	updateMapPoolSchema,
	async ({ tournamentId, mapPool }) =>
		withRegistration(
			tournamentId,
			async ({ tournament, ownTeam }) => {
				const pool = new MapPool(mapPool);
				errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
				const teamPick = tournament.teamPickSettings;
				errorToastIfFalsy(teamPick, "Teams don't pick maps in this tournament");
				errorToastIfFalsy(
					TeamPick.validateTeamPool({
						mapPool: pool,
						teamPick,
						pool: tournament.mapPool,
					}) === "VALID",
					"Invalid map pool",
				);

				await TournamentTeamRepository.upsertCounterpickMaps({
					tournamentTeamId: ownTeam.id,
					mapPool: pool,
				});

				return { statusChangedUserIds: [] };
			},
			{ changesTeamList: false, changesLfgPool: false },
		),
);

/** Checks the user's team in while the check-in is open and its conditions (e.g. a full roster) are met. */
export const checkIn = defineMutation(id, async (tournamentId, { user }) =>
	withRegistration(
		tournamentId,
		async ({ tournament, ownTeam }) => {
			logger.info(
				`Checking in (try): owned tournament team id: ${ownTeam?.id} - user id: ${user.id} - tournament id: ${tournamentId}`,
			);

			const teamMemberOf = tournament.teamMemberOfByUser(user);
			errorToastIfFalsy(teamMemberOf, "You are not in a team");
			errorToastIfFalsy(
				teamMemberOf.checkIns.length === 0,
				"You have already checked in",
			);
			errorToastIfFalsy(
				tournament.regularCheckInIsOpen,
				"Check in is not open",
			);
			errorToastIfFalsy(
				tournament.checkInConditionsFulfilledByTeamId(teamMemberOf.id)
					.isFulfilled,
				`Can't check-in - ${tournament.checkInConditionsFulfilledByTeamId(teamMemberOf.id).reason}`,
			);

			await TournamentTeamRepository.checkIn(teamMemberOf.id);
			PendingCheckIns.clearCache();
			logger.info(
				`Checking in (success): tournament team id: ${teamMemberOf.id} - user id: ${user.id} - tournament id: ${tournamentId}`,
			);

			await resolveNotifications({
				userIds: teamMemberOf.memberUserIds,
				type: "TO_CHECK_IN_OPENED",
				meta: { tournamentId },
			});

			return { statusChangedUserIds: teamMemberOf.memberUserIds };
		},
		{ changesLfgPool: false },
	),
);

/** Adds one of the user's friends or teammates to the team they own. */
export const addPlayer = defineMutation(
	tournamentUserSchema,
	async ({ tournamentId, userId }, { user }) =>
		withRegistration(tournamentId, async ({ tournament, ownTeam }) => {
			errorToastIfFalsy(
				tournament.ctx.teams.every(
					(team) => !team.memberUserIds.includes(userId),
				),
				"User is already in a team",
			);
			errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
			errorToastIfFalsy(
				ownTeam.memberUserIds.length < tournament.maxMembersPerTeam,
				"Team is already at max capacity",
			);
			const friendToAdd = (
				await SQGroupRepository.findFriendsAndTeammates(user.id)
			).friends.find((friendPlayer) => friendPlayer.id === userId);
			errorToastIfFalsy(friendToAdd, "Not a friend");
			errorToastIfFalsy(tournament.registrationOpen, "Registration is closed");

			await TeamEligibility.requireEligible({
				tournament,
				userId,
				username: friendToAdd.username,
			});

			errorToastIfFalsy(
				await addPlayerToOwnTeam({
					tournamentId,
					teamId: ownTeam.id,
					userId,
				}),
				"User is already in a team",
			);

			await TeamJoin.afterJoined({
				tournament,
				teamId: ownTeam.id,
				userIds: [userId],
				addedBy: { username: user.username, team: ownTeam },
			});

			return { statusChangedUserIds: [] };
		}),
);

/** Adds every member of one of the user's sendou.ink teams who can play (up to the spots left) to the team they own. */
export const addTeamPlayers = defineMutation(
	addTeamPlayersSchema,
	async ({ tournamentId, teamId }, { user }) =>
		withRegistration(tournamentId, async ({ tournament, ownTeam }) => {
			errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
			errorToastIfFalsy(tournament.registrationOpen, "Registration is closed");

			const friendPlayers = await SQGroupRepository.findFriendsAndTeammates(
				user.id,
			);
			errorToastIfFalsy(
				friendPlayers.teams.some((team) => team.id === teamId),
				"Team id does not match any of the teams you are in",
			);

			const candidates = friendPlayers.friends.filter(
				(friendPlayer) =>
					friendPlayer.teamId === teamId &&
					getMemberRoleType(friendPlayer) !== "OTHER" &&
					tournament.ctx.teams.every(
						(team) => !team.memberUserIds.includes(friendPlayer.id),
					) &&
					(!tournament.ctx.settings.requireInGameNames ||
						friendPlayer.inGameName),
			);
			errorToastIfFalsy(candidates.length > 0, "No players to add");

			const spotsLeft =
				tournament.maxMembersPerTeam - ownTeam.memberUserIds.length;
			errorToastIfFalsy(spotsLeft > 0, "Team is already at max capacity");

			const addedUserIds: number[] = [];
			const skippedReasons: Array<string> = [];
			for (const candidate of candidates) {
				if (addedUserIds.length >= spotsLeft) break;

				const reason = await TeamEligibility.ineligibleReason({
					tournament,
					userId: candidate.id,
				});
				if (reason) {
					skippedReasons.push(skippedReasonText(reason));
					continue;
				}

				const added = await addPlayerToOwnTeam({
					tournamentId,
					teamId: ownTeam.id,
					userId: candidate.id,
				});
				if (!added) {
					skippedReasons.push("already in a team");
					continue;
				}
				addedUserIds.push(candidate.id);
			}

			errorToastIfFalsy(
				addedUserIds.length > 0,
				`No players could be added. ${skippedSummary(skippedReasons)}`.trim(),
			);

			await TeamJoin.afterJoined({
				tournament,
				teamId: ownTeam.id,
				userIds: addedUserIds,
				addedBy: { username: user.username, team: ownTeam },
			});

			return {
				statusChangedUserIds: [],
				successMessage:
					skippedReasons.length > 0
						? `Added ${addedUserIds.length} player(s). ${skippedSummary(skippedReasons)}`
						: undefined,
			};
		}),
);

/** Deletes the team the user owns, before checking in (in a league also before registration closes). */
export const unregister = defineMutation(id, async (tournamentId) =>
	withRegistration(tournamentId, async ({ tournament, ownTeam }) => {
		errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
		errorToastIfFalsy(
			!tournament.isInvitational,
			"The organizer manages the roster of an invitational team",
		);
		errorToastIfFalsy(
			ownTeam.checkIns.length === 0,
			"You cannot unregister after checking in",
		);
		errorToastIfFalsy(
			!tournament.isLeague || tournament.registrationOpen,
			"Unregistering from leagues is not possible after registration has closed",
		);

		ChatSystemMessage.notifyRoomsChanged(
			await TournamentTeamRepository.deleteById(ownTeam.id),
		);

		for (const userId of ownTeam.memberUserIds) {
			ShowcaseTournaments.removeFromCached({
				tournamentId,
				type: "participant",
				userId,
			});
		}
		await ShowcaseTournaments.refreshCachedTournamentCounts(tournamentId);

		PendingCheckIns.clearCache();

		return { statusChangedUserIds: ownTeam.memberUserIds };
	}),
);

/**
 * Runs a change to the user's registration before the tournament starts, then has everyone affected refetch: the
 * users whose header status `run` changed, the tournament's own room (the admin teams page) unless
 * `changesTeamList` is `false`, the room of the user's team before the change and the LFG pool's room unless
 * `changesLfgPool` is `false`. `run` answering with `null` or field errors changes nothing.
 */
async function withRegistration<T extends object>(
	tournamentId: number,
	run: (args: {
		tournament: Tournament;
		ownTeam: ReturnType<Tournament["ownedTeamByUser"]>;
	}) => Promise<
		{ statusChangedUserIds: number[]; successMessage?: string } | T | null
	>,
	{
		changesTeamList = true,
		changesLfgPool = true,
	}: { changesTeamList?: boolean; changesLfgPool?: boolean } = {},
) {
	const { tournament, user } = await tournamentFromParams(
		{ id: String(tournamentId) },
		{ for: "action" },
	);
	const teamBeforeAction = tournament.teamMemberOfByUser(user);

	errorToastIfFalsy(
		!tournament.hasStarted,
		"Tournament has started, cannot make edits to registration",
	);

	const result = await run({
		tournament,
		ownTeam: tournament.ownedTeamByUser(user),
	});
	if (!result || !("statusChangedUserIds" in result)) return result;

	clearTournamentDataCache(tournamentId);

	await notifyTournamentStatusChanged(
		tournamentId,
		result.statusChangedUserIds,
	);

	if (changesTeamList) {
		ChatSystemMessage.send({ channel: tournamentChannel(tournamentId) });
	}
	if (teamBeforeAction) {
		ChatSystemMessage.send({
			channel: tournamentTeamChannel({
				tournamentId,
				teamId: teamBeforeAction.id,
			}),
		});
	}
	if (changesLfgPool) {
		ChatSystemMessage.send({ channel: tournamentLFGChannel(tournamentId) });
	}

	const revalidate = result.statusChangedUserIds.includes(user.id)
		? [...REGISTRATION_KEYS, ...OWN_EVENTS_KEYS]
		: REGISTRATION_KEYS;

	return result.successMessage
		? successToast(result.successMessage, { revalidate })
		: reload({ revalidate });
}

function skippedReasonText(reason: TeamEligibility.IneligibleReason) {
	switch (reason) {
		case "USER_NOT_FOUND":
			return "user not found";
		case "SITE_BANNED":
			return "banned from sendou.ink";
		case "ORG_BANNED":
			return "banned by the organization";
		case "NO_FRIEND_CODE":
			return "no friend code";
		case "NO_IN_GAME_NAME":
			return "no in-game name";
		default:
			assertUnreachable(reason);
	}
}

// names are left out on purpose: the message travels in a redirect's query string
function skippedSummary(reasons: Array<string>) {
	if (reasons.length === 0) return "";

	const counts = R.countBy(reasons, (reason) => reason);

	return `Skipped ${reasons.length} player(s): ${Object.entries(counts)
		.map(([reason, count]) => `${reason} (${count})`)
		.join(", ")}`;
}

/** @returns `false` when the user turned out to be in a team already. */
async function addPlayerToOwnTeam({
	tournamentId,
	teamId,
	userId,
}: {
	tournamentId: number;
	teamId: number;
	userId: number;
}) {
	const leftLfgUserIds = await TeamJoin.beforeJoin({ userId, tournamentId });
	const joinedUserIds = await TournamentTeamRepository.join({
		userId,
		newTeamId: teamId,
	});
	ChatSystemMessage.notifyRoomsChanged([
		...leftLfgUserIds,
		...(joinedUserIds ?? []),
	]);

	return Boolean(joinedUserIds);
}
