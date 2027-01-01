"use server";

import { REVALIDATE_ALL } from "@solidjs/web";
import * as R from "remeda";
import { instantToSeconds } from "~/db/database-time";
import { refreshApiTokensCache } from "~/features/api-public/api-public-utils.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import * as LinkedRoles from "~/features/discord/core/LinkedRoles.server";
import { deleteFromS3 } from "~/features/img-upload/s3.server";
import { clearCachedTeamLeaderboards } from "~/features/leaderboards/core/leaderboards.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import { refreshUserSkills } from "~/features/mmr/tiered.server";
import { refreshSendouQInstance } from "~/features/sendouq/core/SendouQ.server";
import { clearAllTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { clearXPLeaderboardCaches } from "~/features/user-page/core/widgets/utils.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { isAdmin, isDev, isStaff } from "~/modules/permissions/utils";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import { id, normalizeFriendCode } from "~/utils/schema";
import { errorIsSqliteForeignKeyConstraintFailure } from "~/utils/sql";
import {
	errorToast,
	errorToastIfFalsy,
	successToast,
} from "~/utils/toasts.server";
import * as AdminRepository from "../AdminRepository.server";
import {
	banUserSchema,
	claimPlaceholderSchema,
	forcePatronSchema,
	linkPlayerSchema,
	migrateUserSchema,
	refreshPlusTiersSchema,
	updateFriendCodeSchema,
	userActionSchema,
} from "../admin-schemas";
import { plusTiersFromVotingAndLeaderboard } from "../core/plus-tier.server";
import * as ModActionLogRepository from "../ModActionLogRepository.server";

// what staff change about a user shows all over the site, so these refresh every query

/** Moves the old user's data to the new account, which replaces theirs. */
export const migrateUser = defineFormMutation(
	migrateUserSchema,
	async ({ oldUser, newUser }) => {
		requireRole("STAFF");
		requireAdminForPrivilegedUsers([oldUser, newUser]);
		errorToastIfFalsy(oldUser !== newUser, "Old and new user are the same");

		const mergedUser = await UserRepository.findLeanById(newUser);

		try {
			const errorMessage = await AdminRepository.migrate({
				oldUserId: oldUser,
				newUserId: newUser,
			});

			if (errorMessage) {
				errorToast(`Migration failed. Reason: ${errorMessage}`);
			}

			await ModActionLogRepository.insert({
				type: "MIGRATE_ACCOUNT",
				targetUserId: oldUser,
				metadata: { mergedUsername: mergedUser?.username ?? `#${newUser}` },
			});

			await Bans.refresh();
		} catch (error) {
			if (errorIsSqliteForeignKeyConstraintFailure(error)) {
				errorToast(
					"New user has data preventing the migration (e.g. member of tournament teams or SendouQ played)",
				);
			}

			throw error;
		}

		return successToast("Account migrated", { revalidate: REVALIDATE_ALL });
	},
);

/** Moves the results, skill and stats of a player without an account to the user and deletes the placeholder. */
export const claimPlaceholder = defineMutation(
	claimPlaceholderSchema,
	async ({ placeholderUserId, user: userId }) => {
		requireRole("STAFF");

		const placeholder =
			await UserRepository.findPlaceholderById(placeholderUserId);

		try {
			const result = await AdminRepository.claimPlaceholder({
				placeholderUserId,
				userId,
			});

			if (result.error !== null) {
				errorToast(`Claiming failed. Reason: ${result.error}`);
			}

			await ModActionLogRepository.insert({
				type: "CLAIM_PLACEHOLDER",
				targetUserId: userId,
				metadata: {
					mergedUsername: placeholder?.username ?? `#${placeholderUserId}`,
				},
			});

			for (const season of result.skillSeasons) {
				await refreshUserSkills(season);
				clearCachedTeamLeaderboards(season);
			}
		} catch (error) {
			if (errorIsSqliteForeignKeyConstraintFailure(error)) {
				errorToast("Placeholder has data preventing the claim");
			}

			throw error;
		}

		clearAllTournamentDataCache();

		return successToast("Placeholder claimed", { revalidate: REVALIDATE_ALL });
	},
);

export const refreshPlusTiers = defineFormMutation(
	refreshPlusTiersSchema,
	async () => {
		requireRole("ADMIN");

		const membersBefore = await UserRepository.findAllPlusServerMembers();

		await AdminRepository.replacePlusTiers(
			await plusTiersFromVotingAndLeaderboard(),
		);

		const membersAfter = await UserRepository.findAllPlusServerMembers();

		void LinkedRoles.syncUsers(
			R.unique(
				[...membersBefore, ...membersAfter].map((member) => member.userId),
			),
		);

		await ModActionLogRepository.insert({
			type: "REFRESH_PLUS_TIERS",
			targetUserId: null,
			metadata: null,
		});

		return successToast("Plus tiers refreshed", { revalidate: REVALIDATE_ALL });
	},
);

/** Makes the user a patron of the tier until the given time, whatever they pay. */
export const forcePatron = defineFormMutation(
	forcePatronSchema,
	async ({ user: userId, patronTier, patronExpiresAt }) => {
		requireRole("ADMIN");

		await AdminRepository.forcePatron({
			id: userId,
			patronStartedAt: new Date(),
			patronTier: Number(patronTier),
			patronExpiresAt: new Date(patronExpiresAt.epochMilliseconds),
		});
		await ModActionLogRepository.insert({
			type: "FORCE_PATRON",
			targetUserId: userId,
			metadata: {
				patronTier: Number(patronTier),
				expiresAt: instantToSeconds(patronExpiresAt),
			},
		});

		return successToast("Patron status updated", {
			revalidate: REVALIDATE_ALL,
		});
	},
);

export const giveArtist = defineFormMutation(
	userActionSchema,
	async ({ user: userId }) => {
		requireRole("STAFF");

		await AdminRepository.makeArtistByUserId(userId);
		await ModActionLogRepository.insertRoleGiven({ userId, role: "ARTIST" });

		return successToast("Artist permissions given", {
			revalidate: REVALIDATE_ALL,
		});
	},
);

export const giveVideoAdder = defineFormMutation(
	userActionSchema,
	async ({ user: userId }) => {
		requireRole("STAFF");

		await AdminRepository.makeVideoAdderByUserId(userId);
		await ModActionLogRepository.insertRoleGiven({
			userId,
			role: "VIDEO_ADDER",
		});

		return successToast("VoD adder permissions given", {
			revalidate: REVALIDATE_ALL,
		});
	},
);

export const givePublicMapNoteAdder = defineFormMutation(
	userActionSchema,
	async ({ user: userId }) => {
		requireRole("STAFF");

		await AdminRepository.makePublicMapNoteAdderByUserId(userId);
		await ModActionLogRepository.insertRoleGiven({
			userId,
			role: "PUBLIC_MAP_NOTE_ADDER",
		});

		return successToast("Public map note permissions given", {
			revalidate: REVALIDATE_ALL,
		});
	},
);

export const giveTournamentOrganizer = defineFormMutation(
	userActionSchema,
	async ({ user: userId }) => {
		requireRole("ADMIN");

		await AdminRepository.makeTournamentOrganizerByUserId(userId);
		await ModActionLogRepository.insertRoleGiven({
			userId,
			role: "TOURNAMENT_ORGANIZER",
		});

		return successToast("Tournament permissions given", {
			revalidate: REVALIDATE_ALL,
		});
	},
);

export const giveApiAccess = defineFormMutation(
	userActionSchema,
	async ({ user: userId }) => {
		requireRole("ADMIN");

		await AdminRepository.makeApiAccesserByUserId(userId);
		await ModActionLogRepository.insertRoleGiven({
			userId,
			role: "API_ACCESS",
		});

		return successToast("API access granted", { revalidate: REVALIDATE_ALL });
	},
);

/** Links the user to the X Battle player their placements are of. */
export const linkPlayer = defineFormMutation(
	linkPlayerSchema,
	async ({ user: userId, playerId }) => {
		requireRole("STAFF");

		await AdminRepository.linkUserAndPlayer({ userId, playerId });
		await ModActionLogRepository.insert({
			type: "LINK_PLAYER",
			targetUserId: userId,
			metadata: { playerId },
		});
		clearXPLeaderboardCaches();

		return successToast("Linked user and player", {
			revalidate: REVALIDATE_ALL,
		});
	},
);

/** Bans the user from the site, for good without `expiresAt`. */
export const banUser = defineFormMutation(
	banUserSchema,
	async ({ user: userId, expiresAt, reason }, { user }) => {
		requireRole("STAFF");
		requireAdminForPrivilegedUsers([userId]);
		errorToastIfFalsy(!isAdmin({ id: userId }), "The admin can't be banned");

		notFoundIfNullish(await UserRepository.findLeanById(userId));

		await AdminRepository.banUser({
			bannedReason: reason ?? null,
			userId,
			banned: expiresAt ? new Date(expiresAt.epochMilliseconds) : 1,
			bannedByUserId: user.id,
		});
		await ModActionLogRepository.insert({
			type: "BAN_USER",
			targetUserId: userId,
			metadata: {
				reason: reason ?? null,
				expiresAt: expiresAt ? instantToSeconds(expiresAt) : null,
			},
		});

		await Bans.refresh();
		await refreshApiTokensCache();

		void LinkedRoles.syncUsers([userId]);

		return successToast("User banned", { revalidate: REVALIDATE_ALL });
	},
);

export const unbanUser = defineFormMutation(
	userActionSchema,
	async ({ user: userId }, { user }) => {
		requireRole("STAFF");

		notFoundIfNullish(await UserRepository.findLeanById(userId));

		await AdminRepository.unbanUser({ userId, unbannedByUserId: user.id });
		await ModActionLogRepository.insert({
			type: "UNBAN_USER",
			targetUserId: userId,
			metadata: null,
		});

		await Bans.refresh();

		void LinkedRoles.syncUsers([userId]);

		return successToast("User unbanned", { revalidate: REVALIDATE_ALL });
	},
);

/** Sets the friend code of the user, who can't change theirs. */
export const updateFriendCode = defineFormMutation(
	updateFriendCodeSchema,
	async (values, { user }) => {
		requireRole("STAFF");

		const friendCode = normalizeFriendCode(values.friendCode);
		await UserRepository.insertFriendCode({
			friendCode,
			submitterUserId: user.id,
			userId: values.user,
		});
		await ModActionLogRepository.insert({
			type: "UPDATE_FRIEND_CODE",
			targetUserId: values.user,
			metadata: { friendCode },
		});

		return successToast("Friend code updated", { revalidate: REVALIDATE_ALL });
	},
);

/** Turns off the user's avoiding of Splattercolor Screen, which they can't do themselves. */
export const turnOffNoScreen = defineFormMutation(
	userActionSchema,
	async ({ user: userId }) => {
		requireRole("STAFF");

		errorToastIfFalsy(
			await MatchProfileRepository.disableNoScreenByUserId(userId),
			"The user is not avoiding Splattercolor Screen",
		);

		await ModActionLogRepository.insert({
			type: "TURN_OFF_NO_SCREEN",
			targetUserId: userId,
			metadata: null,
		});

		await refreshSendouQInstance();

		return successToast("Avoiding Splattercolor Screen turned off", {
			revalidate: REVALIDATE_ALL,
		});
	},
);

/** Removes a custom chat sticker or emote that breaks the rules, its file included. */
export const removeChatCustomImage = defineMutation(
	id,
	async (customImageId) => {
		requireRole("STAFF");

		const fileName = notFoundIfNullish(
			await ChatCustomImageRepository.removeByModerator(customImageId),
		);
		await deleteFromS3([fileName]);

		return successToast("Removed", { revalidate: REVALIDATE_ALL });
	},
);

/** Staff can't take over or lock out the accounts of the admin, each other or developers. */
function requireAdminForPrivilegedUsers(userIds: number[]) {
	const isPrivileged = userIds
		.map((userId) => ({ id: userId }))
		.some((user) => isAdmin(user) || isStaff(user) || isDev(user));

	if (isPrivileged) requireRole("ADMIN");
}
