import * as R from "remeda";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import { MapPool } from "~/features/map-list-generator/core/map-pool";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getMemberRoleType } from "~/features/team/team-utils";
import * as PendingCheckIns from "~/features/tournament/core/PendingCheckIns.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import {
	clearTournamentDataCache,
	notifyTournamentStatusChanged,
	tournamentFromParams,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import {
	tournamentChannel,
	tournamentTeamChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentLFGChannel } from "~/features/tournament-lfg/tournament-lfg-utils";
import { defineAction } from "~/form/define-action.server";
import { logger } from "~/utils/logger";
import { errorToastIfFalsy, successToast } from "~/utils/remix.server";
import { toDBBoolean } from "~/utils/sql";
import { assertUnreachable } from "~/utils/types";
import * as TeamEligibility from "../core/TeamEligibility.server";
import * as TeamJoin from "../core/TeamJoin.server";
import * as TeamPick from "../core/TeamPick";
import { registerSchema } from "../tournament-schemas.server";

export const action = defineAction(
	{
		body: async ({ params }) => {
			const { tournament, user } = await tournamentFromParams(params, {
				for: "action",
			});

			return registerSchema({
				tournament,
				ownTeamId: tournament.ownedTeamByUser(user)?.id,
			});
		},
	},
	async ({ params, body: data, resolveImages }) => {
		const { tournament, tournamentId, user } = await tournamentFromParams(
			params,
			{ for: "action" },
		);
		const ownTeam = tournament.ownedTeamByUser(user);
		const teamBeforeAction = tournament.teamMemberOfByUser(user);

		errorToastIfFalsy(
			!tournament.hasStarted,
			"Tournament has started, cannot make edits to registration",
		);

		const ownTeamCheckedIn = Boolean(ownTeam && ownTeam.checkIns.length > 0);
		let statusChangedUserIds: number[] = [];
		let successMessage: string | null = null;

		switch (data._action) {
			case "UPSERT_TEAM": {
				const linkedTeamId = data.teamId ? Number(data.teamId) : null;

				errorToastIfFalsy(
					!linkedTeamId ||
						(await TeamRepository.findAllByMemberUserId(user.id)).some(
							(team) => team.id === linkedTeamId,
						),
					"Team id does not match any of the teams you are in",
				);

				// linked teams source their name and logo from the sendou.ink team
				const name = (
					linkedTeamId
						? (await TeamRepository.findById(linkedTeamId))?.name
						: data.pickUpName
				)!;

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
				const resolved = linkedTeamId
					? null
					: await resolveImages({
							isCurrentImgId: async (imgId) =>
								Boolean(ownTeam) &&
								(await tournamentTeamsFullCached({ tournamentId, user })).some(
									(team) =>
										team.id === ownTeam?.id && team.avatarImgId === imgId,
								),
						});
				const avatarImgId =
					resolved?._action === "UPSERT_TEAM" ? resolved.logo : null;

				if (ownTeam) {
					await TournamentTeamRepository.update({
						avatarImgId,
						team: {
							id: ownTeam.id,
							name,
							prefersNotToHost: toDBBoolean(data.prefersNotToHost),
							teamId: linkedTeamId,
						},
					});
				} else {
					ChatSystemMessage.notifyRoomsChanged(
						await TeamJoin.beforeJoin({ userId: user.id, tournamentId }),
					);
					const createdTeam = await TournamentTeamRepository.insert({
						team: {
							name,
							prefersNotToHost: toDBBoolean(data.prefersNotToHost),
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
					statusChangedUserIds = [user.id];
				}
				break;
			}
			case "DELETE_TEAM_MEMBER": {
				errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
				errorToastIfFalsy(
					!tournament.isInvitational,
					"The organizer manages the roster of an invitational team",
				);
				errorToastIfFalsy(
					ownTeam.memberUserIds.includes(data.userId),
					"User is not in your team",
				);
				errorToastIfFalsy(data.userId !== user.id, "Can't kick yourself");

				// a full roster is a check-in condition, so kicking below it after checking in is not allowed
				errorToastIfFalsy(
					!ownTeamCheckedIn ||
						ownTeam.memberUserIds.length > tournament.minMembersPerTeam,
					"Can't kick a member after checking in",
				);

				await TournamentTeamRepository.leave({
					teamId: ownTeam.id,
					userId: data.userId,
				});

				ShowcaseTournaments.removeFromCached({
					tournamentId,
					type: "participant",
					userId: data.userId,
				});
				await ShowcaseTournaments.refreshCachedTournamentCounts(tournamentId);

				PendingCheckIns.clearCache();
				statusChangedUserIds = [data.userId];
				break;
			}
			case "LEAVE_TEAM": {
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
				statusChangedUserIds = [user.id];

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

				break;
			}
			case "UPDATE_MAP_POOL": {
				const mapPool = new MapPool(data.mapPool);
				errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
				const teamPick = tournament.teamPickSettings;
				errorToastIfFalsy(teamPick, "Teams don't pick maps in this tournament");
				errorToastIfFalsy(
					TeamPick.validateTeamPool({
						mapPool,
						teamPick,
						pool: tournament.mapPool,
					}) === "VALID",
					"Invalid map pool",
				);

				await TournamentTeamRepository.upsertCounterpickMaps({
					tournamentTeamId: ownTeam.id,
					mapPool: new MapPool(data.mapPool),
				});
				break;
			}
			case "CHECK_IN": {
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

				statusChangedUserIds = teamMemberOf.memberUserIds;
				break;
			}
			case "ADD_PLAYER": {
				errorToastIfFalsy(
					tournament.ctx.teams.every(
						(team) => !team.memberUserIds.includes(data.userId),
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
				).friends.find((friendPlayer) => friendPlayer.id === data.userId);
				errorToastIfFalsy(friendToAdd, "Not a friend");
				errorToastIfFalsy(
					tournament.registrationOpen,
					"Registration is closed",
				);

				await TeamEligibility.requireEligible({
					tournament,
					userId: data.userId,
					username: friendToAdd.username,
				});

				errorToastIfFalsy(
					await addPlayerToOwnTeam({
						tournamentId,
						teamId: ownTeam.id,
						userId: data.userId,
					}),
					"User is already in a team",
				);

				await TeamJoin.afterJoined({
					tournament,
					teamId: ownTeam.id,
					userIds: [data.userId],
					addedBy: { username: user.username, team: ownTeam },
				});

				break;
			}
			case "ADD_TEAM_PLAYERS": {
				errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
				errorToastIfFalsy(
					tournament.registrationOpen,
					"Registration is closed",
				);

				const friendPlayers = await SQGroupRepository.findFriendsAndTeammates(
					user.id,
				);
				errorToastIfFalsy(
					friendPlayers.teams.some((team) => team.id === data.teamId),
					"Team id does not match any of the teams you are in",
				);

				const candidates = friendPlayers.friends.filter(
					(friendPlayer) =>
						friendPlayer.teamId === data.teamId &&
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

				if (skippedReasons.length > 0) {
					successMessage = `Added ${addedUserIds.length} player(s). ${skippedSummary(skippedReasons)}`;
				}

				break;
			}
			case "UNREGISTER": {
				errorToastIfFalsy(ownTeam, "You are not registered to this tournament");
				errorToastIfFalsy(
					!tournament.isInvitational,
					"The organizer manages the roster of an invitational team",
				);
				errorToastIfFalsy(
					!ownTeamCheckedIn,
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
				statusChangedUserIds = ownTeam.memberUserIds;

				break;
			}
			default: {
				assertUnreachable(data);
			}
		}

		clearTournamentDataCache(tournamentId);

		await notifyTournamentStatusChanged(tournamentId, statusChangedUserIds);

		// every other action changes a team as listed on the admin teams page
		if (data._action !== "UPDATE_MAP_POOL") {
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
		// every other action changes a roster or a team shown in the LFG pool
		if (data._action !== "UPDATE_MAP_POOL" && data._action !== "CHECK_IN") {
			ChatSystemMessage.send({ channel: tournamentLFGChannel(tournamentId) });
		}

		if (successMessage) successToast(successMessage);

		return null;
	},
);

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
