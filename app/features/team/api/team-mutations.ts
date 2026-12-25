"use server";

import { redirect, reload } from "@solidjs/web";
import {
	OWN_EVENTS_KEYS,
	teamSchedule,
} from "~/features/availability/api/schedule-queries";
import * as friendsQueries from "~/features/friends/api/friends-queries";
import * as rootQueries from "~/features/layout/api/root-queries";
import * as lfgQueries from "~/features/lfg/api/lfg-queries";
import * as plansQueries from "~/features/map-planner/api/plans-queries";
import * as sqQueries from "~/features/sendouq/api/q-queries";
import * as ThemePalette from "~/features/theme/core/ThemePalette";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { resolveImageFields } from "~/form/parse.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { errorToastIfFalsy, notFoundIfNullish } from "~/utils/remix.server";
import { teamPage } from "~/utils/urls";
import * as TeamRepository from "../TeamRepository.server";
import type { MemberRole, MemberRoleType } from "../team-constants";
import {
	CUSTOM_ROLE_VALUE,
	editTeamFormSchema,
	joinTeamSchema,
	teamMutationSchema,
	transferOwnershipSchema,
	updateRosterSchema,
	updateTeamCustomThemeSchema,
	updateTeamMapModePreferencesSchema,
} from "../team-schemas";
import { createTeamSchemaServer } from "../team-schemas.server";
import {
	canAddCustomizedColors,
	isTeamMember,
	isTeamOwner,
	maxTeamCount,
	resolveNewOwner,
	teamCustomUrl,
	validateInviteCode,
} from "../team-utils";
import * as queries from "./team-queries";

// a team's posts go with it and its members, and the post form offers the viewer's main team
const LFG_KEYS = [lfgQueries.lfgPosts.key, lfgQueries.lfgPostForm.key];

/** Where the viewer's teammates are listed: the sidebar, the friends page and the picker of SendouQ group members. */
const TEAMMATES_KEYS = [
	rootQueries.layoutData.key,
	friendsQueries.friendsPage.key,
	sqQueries.friendsForAdding.key,
];

/**
 * Where the viewer's teams show besides the team's own page: their main team, the top nav's menu, the map planner's note
 * teams, their teammates (the picker of SendouQ group members too), the teams' events, the team widget and whether they can add another.
 */
const OWN_TEAMS_LISTED_KEYS = [
	rootQueries.viewer.key,
	queries.newTeam.key,
	plansQueries.mapNoteTeams.key,
	friendsQueries.friendsPage.key,
	sqQueries.friendsForAdding.key,
	userPageQueries.userWidgets.key,
	...OWN_EVENTS_KEYS,
	...LFG_KEYS,
];

/** Creates a team owned by the viewer, their main team when it is their first, and goes to its page. */
export const createTeam = defineFormMutation(
	createTeamSchemaServer,
	async (values, { user }) => {
		const currentTeamCount = await TeamRepository.countByMemberUserId(user.id);
		errorToastIfFalsy(
			currentTeamCount < maxTeamCount(user),
			"Already in max amount of teams",
		);

		const team = await TeamRepository.insert({
			ownerUserId: user.id,
			name: values.name,
			isMainTeam: currentTeamCount === 0,
		});

		return redirect(teamPage(team.customUrl), {
			revalidate: ownTeamsChangedKeys(),
		});
	},
);

/** The viewer leaves the team, its ownership passing on when they owned it. */
export const leaveTeam = defineMutation(
	teamMutationSchema,
	async ({ customUrl }, { user }) => {
		const team = await teamByCustomUrl(customUrl);

		errorToastIfFalsy(
			isTeamMember({ user, team }),
			"You are not a member of this team",
			{ revalidate: [queries.teamLayout.key] },
		);

		const newOwner = isTeamOwner({ user, team })
			? resolveNewOwner(team.members)
			: null;
		errorToastIfFalsy(
			!isTeamOwner({ user, team }) || newOwner,
			"You can't leave the team if you are the owner and there is no other member to become the owner",
		);

		await TeamRepository.handleMemberLeaving({
			teamId: team.id,
			userId: user.id,
			newOwnerUserId: newOwner?.id,
		});

		return reload({ revalidate: ownTeamsChangedKeys() });
	},
);

/** Makes the team the viewer's main team. */
export const makeMainTeam = defineMutation(
	teamMutationSchema,
	async ({ customUrl }) => {
		const team = await teamByCustomUrl(customUrl);

		await TeamRepository.switchOwnMainTeam(team.id);

		return reload({ revalidate: ownTeamsChangedKeys() });
	},
);

/** Deletes the team, by one allowed to, and goes to the front page. */
export const deleteTeam = defineMutation(
	teamMutationSchema,
	async ({ customUrl }) => {
		const team = await teamByCustomUrl(customUrl);

		requirePermission(team, "DELETE");

		await TeamRepository.deleteById(team.id);

		return redirect("/", {
			// not the deleted team's own page, still on screen as the answer lands
			revalidate: OWN_TEAMS_LISTED_KEYS,
		});
	},
);

/** The team's owner hands its ownership to another member. */
export const transferOwnership = defineMutation(
	transferOwnershipSchema,
	async ({ customUrl, newOwnerUserId }, { user }) => {
		const team = await teamByCustomUrl(customUrl);

		errorToastIfFalsy(
			isTeamOwner({ user, team }),
			"Only the owner can transfer ownership",
			{ revalidate: [queries.teamLayout.key] },
		);
		errorToastIfFalsy(
			newOwnerUserId !== user.id &&
				isTeamMember({ user: { id: newOwnerUserId }, team }),
			"New owner must be another member of the team",
			{ revalidate: [queries.teamLayout.key] },
		);

		await TeamRepository.transferOwnership({
			teamId: team.id,
			oldOwnerUserId: user.id,
			newOwnerUserId,
		});

		return reload({ revalidate: [queries.teamLayout.key] });
	},
);

/** Saves the team's profile from its edit form and goes to its page (the custom URL follows the name). */
export const editTeam = defineFormMutation(
	editTeamFormSchema,
	async (values) => {
		const team = await teamByCustomUrl(values.customUrl);

		requirePermission(team, "EDIT");

		const data = await resolveImageFields({
			schema: editTeamFormSchema,
			data: values,
			isCurrentImgId: (imgId) =>
				imgId === team.avatarImgId || imgId === team.bannerImgId,
		});

		const newCustomUrl = teamCustomUrl(data.name);
		const duplicateTeam = await TeamRepository.findByCustomUrl(newCustomUrl);

		if (duplicateTeam && duplicateTeam.id !== team.id) {
			return fieldErrors({ name: "forms:errors.duplicateName" });
		}

		const updatedTeam = await TeamRepository.update({
			id: team.id,
			name: data.name,
			bio: data.bio,
			bsky: data.bsky,
			tag: data.tag,
			avatarImgId: data.logo,
			bannerImgId: data.banner,
		});

		return redirect(teamPage(updatedTeam.customUrl), {
			revalidate: [...ownTeamsChangedKeys(), queries.teamEditForm.key],
		});
	},
);

/** Sets the team's custom theme, `null` resetting it, for a team with a supporter as a member. */
export const updateTeamCustomTheme = defineMutation(
	updateTeamCustomThemeSchema,
	async ({ customUrl, newValue }) => {
		const team = await editableTeam(customUrl);

		errorToastIfFalsy(
			canAddCustomizedColors(team),
			"Team does not have custom theme access",
		);

		await TeamRepository.updateCustomTheme({
			id: team.id,
			customTheme: newValue ? ThemePalette.build(newValue) : null,
		});

		return reload({
			revalidate: [queries.teamLayout.key, queries.teamEditForm.key],
		});
	},
);

/** Saves the team's map and mode preferences. */
export const updateTeamMapModePreferences = defineFormMutation(
	updateTeamMapModePreferencesSchema,
	async ({ customUrl, mapModePreferences }) => {
		const team = await editableTeam(customUrl);

		await TeamRepository.updateMapModePreferences({
			id: team.id,
			mapModePreferences,
		});

		return reload({ revalidate: [queries.teamEditForm.key] });
	},
);

/** Clears the team's map and mode preferences. */
export const removeTeamMapModePreferences = defineMutation(
	teamMutationSchema,
	async ({ customUrl }) => {
		const team = await editableTeam(customUrl);

		await TeamRepository.updateMapModePreferences({
			id: team.id,
			mapModePreferences: null,
		});

		return reload({ revalidate: [queries.teamEditForm.key] });
	},
);

/** Makes a new invite code for the team, the old join link no longer working. */
export const resetInviteCode = defineMutation(
	teamMutationSchema,
	async ({ customUrl }) => {
		const team = await teamByCustomUrl(customUrl);
		requirePermission(team, "MANAGE_ROSTER");

		await TeamRepository.resetInviteCode(team.id);

		return reload({ revalidate: [queries.teamRoster.key] });
	},
);

/**
 * Saves the roster form: the members' roles, editor rights and order, kicking the members shown when the page loaded
 * who were removed from it. Goes to the team's page.
 */
export const updateRoster = defineFormMutation(
	updateRosterSchema,
	async (values, { user }) => {
		const team = await teamByCustomUrl(values.customUrl);
		requirePermission(team, "MANAGE_ROSTER");

		const submittedIds = new Set(values.members.map((m) => m.userId));
		const loadedIds = new Set(values.loadedMemberIds);
		const existingMembersById = new Map(
			team.members.map((member) => [member.id, member]),
		);

		for (const member of values.members) {
			errorToastIfFalsy(
				existingMembersById.has(member.userId),
				"Member not found",
				{ revalidate: [queries.teamLayout.key, queries.teamRoster.key] },
			);
		}

		const kickedUserIds = team.members
			.filter(
				(member) => loadedIds.has(member.id) && !submittedIds.has(member.id),
			)
			.map((member) => {
				errorToastIfFalsy(!member.isOwner, "Can't kick the owner");
				errorToastIfFalsy(member.id !== user.id, "Can't kick yourself");
				return member.id;
			});

		await TeamRepository.updateRoster({
			teamId: team.id,
			members: values.members.map((member, index) => {
				const isCustom = member.role === CUSTOM_ROLE_VALUE;
				const existing = existingMembersById.get(member.userId);
				const isProtectedMember = Boolean(
					existing?.isOwner || existing?.id === user.id,
				);

				return {
					userId: member.userId,
					role: isCustom ? null : ((member.role || null) as MemberRole | null),
					customRole: isCustom ? member.customRole || null : null,
					roleType: isCustom
						? ((member.roleType || null) as MemberRoleType | null)
						: null,
					isManager: isProtectedMember
						? Boolean(existing?.isManager)
						: member.isManager,
					order: index,
				};
			}),
			kickedUserIds,
		});

		return redirect(teamPage(team.customUrl), {
			revalidate: [
				queries.teamLayout.key,
				teamSchedule.key,
				userPageQueries.userWidgets.key,
				...LFG_KEYS,
				...(kickedUserIds.length > 0 ? TEAMMATES_KEYS : []),
			],
		});
	},
);

/** The viewer joins the team with the invite code of its join link and goes to its page. */
export const joinTeam = defineMutation(
	joinTeamSchema,
	async ({ customUrl, inviteCode }, { user }) => {
		const team = await teamByCustomUrl(customUrl, { includeInviteCode: true });

		errorToastIfFalsy(
			validateInviteCode({
				inviteCode,
				realInviteCode: team.inviteCode!,
				team,
				user,
				reachedTeamCountLimit: false, // checked in the DB transaction
			}) === "VALID",
			"Invite code is invalid",
		);

		await TeamRepository.insertOwnMembership({
			maxTeamsAllowed: maxTeamCount(user),
			teamId: team.id,
		});

		return redirect(teamPage(team.customUrl), {
			revalidate: ownTeamsChangedKeys(),
		});
	},
);

/** What a change to the viewer's teams changes: the team's page and where their teams show. */
function ownTeamsChangedKeys() {
	return [queries.teamLayout.key, ...OWN_TEAMS_LISTED_KEYS];
}

async function teamByCustomUrl(
	customUrl: string,
	options?: Parameters<typeof TeamRepository.findByCustomUrl>[1],
) {
	return notFoundIfNullish(
		await TeamRepository.findByCustomUrl(customUrl, options),
	);
}

async function editableTeam(customUrl: string) {
	const team = await teamByCustomUrl(customUrl);
	requirePermission(team, "EDIT");

	return team;
}
