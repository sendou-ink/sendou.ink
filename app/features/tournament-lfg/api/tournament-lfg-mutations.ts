"use server";

import { reload } from "@solidjs/web";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import { OWN_EVENTS_KEYS } from "~/features/availability/api/schedule-queries";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as frontPageQueries from "~/features/front-page/api/front-page-queries";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import * as TeamEligibility from "~/features/tournament/core/TeamEligibility.server";
import * as TeamJoin from "~/features/tournament/core/TeamJoin.server";
import { requireNotBannedByOrganization } from "~/features/tournament/tournament-utils.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	requireTournamentOrganizer,
	tournamentFromParams,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import {
	tournamentChannel,
	tournamentTeamChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { errorToastIfFalsy } from "~/utils/remix.server";
import * as TournamentLFG from "../core/TournamentLFG";
import * as TournamentLFGRepository from "../TournamentLFGRepository.server";
import {
	addSubFormSchema,
	addSubForUserFormSchema,
	joinQueueFormSchema,
	ownGroupSchema,
	setStayAsSubSchema,
	targetGroupSchema,
	targetUserSchema,
	updateGroupFormSchema,
} from "../tournament-lfg-schemas";
import {
	tournamentLFGChannel,
	tournamentLFGGroupChannel,
} from "../tournament-lfg-utils";
import * as queries from "./tournament-lfg-queries";

const LFG_KEYS = [queries.tournamentLfg.key];

/** A merge makes a registered team (or adds members to one): the tournament's teams change along with the queue. */
const LFG_AND_TOURNAMENT_KEYS = [
	...LFG_KEYS,
	...tournamentQueries.TOURNAMENT_LAYOUT_KEYS,
	...frontPageQueries.TEAM_COUNT_KEYS,
];

/**
 * Puts the user in the queue: their registered team (by its owner or a manager, while it has room) or, without a team,
 * a placeholder group of their own with a note and whether they stay as a sub once registration closes.
 */
export const joinQueue = defineFormMutation(
	joinQueueFormSchema,
	async (values, { user }) =>
		withLfgChange(values.tournamentId, async ({ tournament, broadcast }) => {
			const tournamentId = tournament.ctx.id;
			if (await findOwnGroup(tournamentId, user.id)) return;

			errorToastIfFalsy(tournament.registrationOpen, "Registration is closed");
			await requireNotBannedByOrganization({ tournament, user });
			errorToastIfFalsy(
				tournament.canAddNewSubPost,
				"Cannot add sub post at this time",
			);
			const team = tournament.teamMemberOfByUser(user);

			if (team) {
				const teams = await tournamentTeamsFullCached({ tournamentId, user });
				const member = teams
					.find((t) => t.id === team.id)
					?.members.find((m) => m.userId === user.id);
				errorToastIfFalsy(
					TournamentLFG.canPutTeamInQueue(member?.role),
					"Only team owners and managers can join the queue",
				);

				errorToastIfFalsy(
					team.memberUserIds.length < tournament.maxMembersPerTeam,
					"Team is already at max capacity",
				);
				const roomsChangedUserIds = await TournamentLFGRepository.startLooking({
					teamId: team.id,
				});
				ChatSystemMessage.notifyRoomsChanged(roomsChangedUserIds);
			} else {
				await TeamEligibility.requireEligible({
					tournament,
					userId: user.id,
				});
				await TournamentLFGRepository.insertPlaceholderTeam({
					tournamentId,
					userId: user.id,
					isStayAsSub: values.stayAsSub,
					lfgNote: values.note ?? undefined,
				});
			}

			broadcast.lookingUpdate();
		}),
);

/** Invites the target group to merge with the user's own, by a member who manages its invitations. */
export const likeGroup = defineMutation(
	targetGroupSchema,
	async (input, { user }) =>
		withLfgChange(input.tournamentId, async ({ tournament, broadcast }) => {
			errorToastIfFalsy(tournament.registrationOpen, "Registration is closed");

			const groups =
				await TournamentLFGRepository.findLookingTeamsByTournamentId(
					tournament.ctx.id,
				);
			const ownGroup = groups.find((g) =>
				g.members.some((m) => m.id === user.id),
			);
			if (!ownGroup) return;
			requirePermission(ownGroup, "MANAGE_INVITATIONS");

			const targetGroup = groups.find((g) => g.id === input.targetTeamId);
			if (!targetGroup) return;

			await TournamentLFGRepository.insertLike({
				likerTeamId: ownGroup.id,
				targetTeamId: input.targetTeamId,
			});

			notify({
				userIds: targetGroup.members.map((m) => m.id),
				notification: {
					type: "TO_LIKE_RECEIVED",
					meta: {
						tournamentId: tournament.ctx.id,
						tournamentName: tournament.ctx.name,
						likerUsername: user.username,
					},
					pictureUrl: tournament.ctx.logoUrl,
				},
			});

			broadcast.group(ownGroup.id);
			broadcast.group(targetGroup.id);
		}),
);

/** Takes back the user's group's invitation of the target group. */
export const unlikeGroup = defineMutation(
	targetGroupSchema,
	async (input, { user }) =>
		withLfgChange(input.tournamentId, async ({ tournament, broadcast }) => {
			const ownGroup = await findOwnGroup(tournament.ctx.id, user.id);
			if (!ownGroup) return;
			requirePermission(ownGroup, "MANAGE_INVITATIONS");

			await TournamentLFGRepository.deleteLike({
				likerTeamId: ownGroup.id,
				targetTeamId: input.targetTeamId,
			});

			broadcast.group(ownGroup.id);
			broadcast.group(input.targetTeamId);
		}),
);

/**
 * Accepts the target group's invitation: the two groups merge into one team (a registered one surviving a placeholder),
 * as long as every member is eligible and the team merged away hasn't checked in.
 */
export const acceptGroup = defineMutation(
	targetGroupSchema,
	async (input, { user }) =>
		withLfgChange(
			input.tournamentId,
			async ({ tournament, broadcast }) => {
				const tournamentId = tournament.ctx.id;
				errorToastIfFalsy(
					tournament.registrationOpen,
					"Registration is closed",
				);

				const groups =
					await TournamentLFGRepository.findLookingTeamsByTournamentId(
						tournamentId,
					);
				const ownGroup = groups.find((g) =>
					g.members.some((m) => m.id === user.id),
				);
				if (!ownGroup) return;
				requirePermission(ownGroup, "MANAGE_INVITATIONS");

				const theirGroup = groups.find((g) => g.id === input.targetTeamId);
				if (!theirGroup) return;

				const theirLikes = await TournamentLFGRepository.findAllLikesByTeamId(
					input.targetTeamId,
				);
				if (!theirLikes.given.some((like) => like.teamId === ownGroup.id)) {
					return;
				}

				const surviving = TournamentLFG.survivingTeamId({
					ourGroup: {
						id: ownGroup.id,
						isPlaceholder: Boolean(ownGroup.isPlaceholder),
					},
					theirGroup: {
						id: theirGroup.id,
						isPlaceholder: Boolean(theirGroup.isPlaceholder),
					},
				});

				const otherGroup = surviving === ownGroup.id ? theirGroup : ownGroup;

				errorToastIfFalsy(
					!tournament.teamById(otherGroup.id)?.checkIns.length,
					"A team that has checked in can't be merged into another team",
				);
				for (const member of [...ownGroup.members, ...theirGroup.members]) {
					await TeamEligibility.requireEligible({
						tournament,
						userId: member.id,
						username: member.username,
						// a site ban doesn't remove anyone from their team, so it doesn't block merging either
						skip: ["SITE_BANNED"],
					});
				}

				const roomsChangedUserIds = await TournamentLFGRepository.mergeTeams({
					survivingTeamId: surviving,
					otherTeamId: otherGroup.id,
					maxGroupSize: tournament.maxMembersPerTeam,
					requireInGameNames: Boolean(
						tournament.ctx.settings.requireInGameNames,
					),
				});
				clearTournamentDataCache(tournamentId);
				ChatSystemMessage.notifyRoomsChanged(roomsChangedUserIds);

				// the merged team is a registered one, so placeholder groups' members join a team only now
				await TeamJoin.afterJoined({
					tournament,
					teamId: surviving,
					userIds: [ownGroup, theirGroup].flatMap((group) =>
						group.id === surviving && !group.isPlaceholder
							? []
							: group.members.map((member) => member.id),
					),
				});

				notify({
					userIds: theirGroup.members.map((m) => m.id),
					notification: {
						type: "TO_LIKE_ACCEPTED",
						meta: {
							tournamentId,
							tournamentName: tournament.ctx.name,
							accepterUsername: user.username,
						},
						pictureUrl: tournament.ctx.logoUrl,
					},
				});

				await resolveNotifications({
					userIds: ownGroup.members.map((m) => m.id),
					type: "TO_LIKE_RECEIVED",
					meta: { tournamentId },
				});

				broadcast.lookingUpdate();

				// a registered team's roster changed: the admin teams page and its members' register pages
				const registeredGroups = [ownGroup, theirGroup].filter(
					(group) => !group.isPlaceholder,
				);
				if (registeredGroups.length > 0) {
					broadcast.to(tournamentChannel(tournamentId));
				}
				for (const group of registeredGroups) {
					broadcast.to(
						tournamentTeamChannel({ tournamentId, teamId: group.id }),
					);
				}
			},
			[...LFG_AND_TOURNAMENT_KEYS, ...OWN_EVENTS_KEYS],
		),
);

/** Makes a member of the user's own group a manager, by its owner. */
export const giveManager = defineMutation(
	targetUserSchema,
	async (input, { user }) => updateMemberRole({ input, user, role: "MANAGER" }),
);

/** Makes a manager of the user's own group a regular member again, by its owner. */
export const removeManager = defineMutation(
	targetUserSchema,
	async (input, { user }) => updateMemberRole({ input, user, role: "REGULAR" }),
);

/** Saves the note of the user's own group. */
export const updateGroupNote = defineFormMutation(
	updateGroupFormSchema,
	async (values, { user }) =>
		withLfgChange(values.tournamentId, async ({ tournament, broadcast }) => {
			const ownGroup = await findOwnGroup(tournament.ctx.id, user.id);
			if (!ownGroup) return;
			requirePermission(ownGroup, "EDIT_NOTE");

			await TournamentLFGRepository.updateTeamNote({
				teamId: ownGroup.id,
				value: values.note ?? null,
			});

			broadcast.lookingUpdate();
		}),
);

/** Whether the user stays as a sub once registration closes, for a group of one. */
export const setStayAsSub = defineMutation(
	setStayAsSubSchema,
	async (input, { user }) =>
		withLfgChange(input.tournamentId, async ({ tournament }) => {
			const ownGroup = await findOwnGroup(tournament.ctx.id, user.id);
			if (!ownGroup) return;
			// staying as sub lists a group of one as a sub post once registration closes
			if (input.stayAsSub) {
				errorToastIfFalsy(
					tournament.canAddNewSubPost,
					"Cannot add sub post at this time",
				);
			}

			await TournamentLFGRepository.updateOwnStayAsSub({
				teamId: ownGroup.id,
				value: input.stayAsSub,
			});
		}),
);

/** Takes the user's own group out of the queue (a placeholder is deleted), by a member allowed to. */
export const leaveGroup = defineMutation(
	ownGroupSchema,
	async (input, { user }) =>
		withLfgChange(input.tournamentId, async ({ tournament, broadcast }) => {
			const ownGroup = await findOwnGroup(tournament.ctx.id, user.id);
			if (!ownGroup) return;
			requirePermission(ownGroup, "STOP_LOOKING");

			ChatSystemMessage.notifyRoomsChanged(
				await TournamentLFGRepository.leaveLfg({
					userId: user.id,
					tournamentId: tournament.ctx.id,
				}),
			);

			broadcast.lookingUpdate();
		}),
);

/** Takes the group of the given user out of the queue, by an organizer. */
export const deleteGroup = defineMutation(
	targetUserSchema,
	async (input, { user }) =>
		withLfgChange(input.tournamentId, async ({ tournament, broadcast }) => {
			requireTournamentOrganizer(
				tournament,
				user,
				"Only tournament organizers can remove other groups",
			);

			ChatSystemMessage.notifyRoomsChanged(
				await TournamentLFGRepository.leaveLfg({
					userId: input.userId,
					tournamentId: tournament.ctx.id,
				}),
			);

			broadcast.lookingUpdate();
		}),
);

/** Adds the user's own sub post, for a user without a team. */
export const addSub = defineFormMutation(
	addSubFormSchema,
	async (values, { user }) =>
		withLfgChange(values.tournamentId, async ({ tournament, broadcast }) => {
			await requireNotBannedByOrganization({ tournament, user });
			errorToastIfFalsy(!tournament.everyBracketOver, "Tournament is over");
			errorToastIfFalsy(
				tournament.canAddNewSubPost,
				"Cannot add sub post at this time",
			);

			const team = tournament.teamMemberOfByUser(user);
			errorToastIfFalsy(!team, "Already on a team");

			errorToastIfFalsy(
				!(await hasSubPost(tournament.ctx.id, user.id)),
				"Already have a sub post",
			);

			await TournamentLFGRepository.insertSubPost({
				tournamentId: tournament.ctx.id,
				userId: user.id,
				lfgNote: values.message ?? undefined,
			});

			broadcast.lookingUpdate();
		}),
);

/** Adds a sub post for another user, by an organizer (also once registration closed ahead of the start). */
export const addSubForUser = defineFormMutation(
	addSubForUserFormSchema,
	async (values, { user }) =>
		withLfgChange(values.tournamentId, async ({ tournament, broadcast }) => {
			requireTournamentOrganizer(
				tournament,
				user,
				"Only tournament organizers can add subs for other users",
			);
			errorToastIfFalsy(
				tournament.canAddNewSubPostAsOrganizer,
				"Cannot add sub post at this time",
			);
			await requireNotBannedByOrganization({
				tournament,
				user: { id: values.userId },
				message: "The user is banned from events hosted by this organization",
			});

			const targetTeam = tournament.teamMemberOfByUser({ id: values.userId });
			errorToastIfFalsy(
				!targetTeam || targetTeam.droppedOut,
				"User is already on a team",
			);

			errorToastIfFalsy(
				!(await hasSubPost(tournament.ctx.id, values.userId)),
				"User already has a sub post",
			);

			await TournamentLFGRepository.insertSubPost({
				tournamentId: tournament.ctx.id,
				userId: values.userId,
				lfgNote: values.message ?? undefined,
			});

			broadcast.lookingUpdate();
		}),
);

/** Deletes a sub post, the user's own or, by an organizer, anyone's. */
export const deleteSub = defineMutation(
	targetUserSchema,
	async (input, { user }) =>
		withLfgChange(input.tournamentId, async ({ tournament, broadcast }) => {
			errorToastIfFalsy(
				user.id === input.userId || tournament.isOrganizer(user),
				"You can only delete your own sub post",
			);
			errorToastIfFalsy(
				await hasSubPost(tournament.ctx.id, input.userId),
				"No sub post to delete",
			);

			ChatSystemMessage.notifyRoomsChanged(
				await TournamentLFGRepository.leaveLfg({
					userId: input.userId,
					tournamentId: tournament.ctx.id,
				}),
			);

			broadcast.lookingUpdate();
		}),
);

interface LfgBroadcasts {
	/** The whole queue changed shape (a group joining or leaving, a merge, a note, a sub post). */
	lookingUpdate: () => void;
	/** Only the given group's view changed (an invitation it got or gave, a role). */
	group: (groupId: number) => void;
	to: (channel: string) => void;
}

/**
 * Runs an LFG change of the tournament and refreshes the LFG page. The broadcasts it collects are sent once it
 * is done, so the pages refetching see the change. The tournament's cached data leaves the queue out: only a change to
 * a registered team clears it (`clearTournamentDataCache`). A change that turns out to do nothing
 * (its group gone meanwhile) still refreshes the page.
 */
async function withLfgChange(
	tournamentId: number,
	run: (args: {
		tournament: Tournament;
		broadcast: LfgBroadcasts;
	}) => Promise<void>,
	revalidate: string[] = LFG_KEYS,
) {
	const { tournament } = await tournamentFromParams(
		{ id: String(tournamentId) },
		{ for: "action" },
	);

	const broadcasts: Array<{ channel: string }> = [];
	const broadcast: LfgBroadcasts = {
		lookingUpdate: () =>
			broadcasts.push({ channel: tournamentLFGChannel(tournament.ctx.id) }),
		group: (groupId) =>
			broadcasts.push({
				channel: tournamentLFGGroupChannel({
					tournamentId: tournament.ctx.id,
					groupId,
				}),
			}),
		to: (channel) => broadcasts.push({ channel }),
	};

	await run({ tournament, broadcast });

	ChatSystemMessage.send(broadcasts);

	return reload({ revalidate });
}

function updateMemberRole({
	input,
	user,
	role,
}: {
	input: { tournamentId: number; userId: number };
	user: AuthenticatedUser;
	role: "MANAGER" | "REGULAR";
}) {
	return withLfgChange(
		input.tournamentId,
		async ({ tournament, broadcast }) => {
			const ownGroup = await findOwnGroup(tournament.ctx.id, user.id);
			errorToastIfFalsy(ownGroup, "Not in a group");
			requirePermission(ownGroup, "MANAGE_ROLES");

			await TournamentLFGRepository.updateMemberRole({
				teamId: ownGroup.id,
				userId: input.userId,
				role,
			});
			// the group can be a registered team
			clearTournamentDataCache(tournament.ctx.id);

			broadcast.group(ownGroup.id);
		},
	);
}

async function findOwnGroup(tournamentId: number, userId: number) {
	const groups =
		await TournamentLFGRepository.findLookingTeamsByTournamentId(tournamentId);

	return groups.find((g) => g.members.some((m) => m.id === userId));
}

async function hasSubPost(tournamentId: number, userId: number) {
	const subGroups = await TournamentLFGRepository.findSubGroups(tournamentId);

	return subGroups.some((g) => g.members.some((m) => m.id === userId));
}
