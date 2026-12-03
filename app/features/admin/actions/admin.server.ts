import * as R from "remeda";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import { refreshApiTokensCache } from "~/features/api-public/api-public-utils.server";
import { requireUser } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import * as LinkedRoles from "~/features/discord/core/LinkedRoles.server";
import * as ImageRepository from "~/features/img-upload/ImageRepository.server";
import { deleteFromS3 } from "~/features/img-upload/s3.server";
import { clearCachedTeamLeaderboards } from "~/features/leaderboards/core/leaderboards.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import { refreshUserSkills } from "~/features/mmr/tiered.server";
import { refreshSendouQInstance } from "~/features/sendouq/core/SendouQ.server";
import {
	clearAllTournamentDataCache,
	clearTournamentDataCache,
} from "~/features/tournament-bracket/core/Tournament.server";
import { clearXPLeaderboardCaches } from "~/features/user-page/core/widgets/utils.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineAction } from "~/form/define-action.server";
import { requireRole } from "~/modules/permissions/guards.server";
import {
	badRequestIfFalsy,
	errorToast,
	errorToastIfFalsy,
	notFoundIfNullish,
	successToast,
} from "~/utils/remix.server";
import { normalizeFriendCode } from "~/utils/schema";
import { errorIsSqliteForeignKeyConstraintFailure } from "~/utils/sql";
import { assertUnreachable } from "~/utils/types";
import { adminActionSchema } from "../admin-schemas";
import {
	sendUserBannedWebhook,
	sendUserUnbannedWebhook,
} from "../core/discord-webhook.server";
import { plusTiersFromVotingAndLeaderboard } from "../core/plus-tier.server";

export const action = defineAction(
	{ body: adminActionSchema },
	async ({ body }) => {
		const user = requireUser();

		let message: string;
		switch (body._action) {
			case "MIGRATE": {
				requireRole("STAFF");

				try {
					const errorMessage = await AdminRepository.migrate({
						oldUserId: body.oldUser,
						newUserId: body.newUser,
					});

					if (errorMessage) {
						errorToast(`Migration failed. Reason: ${errorMessage}`);
					}

					await Bans.refresh();

					message = "Account migrated";
					break;
				} catch (err) {
					if (errorIsSqliteForeignKeyConstraintFailure(err)) {
						errorToast(
							"New user has data preventing the migration (e.g. member of tournament teams or SendouQ played)",
						);
					}

					throw err;
				}
			}
			case "CLAIM_PLACEHOLDER": {
				requireRole("STAFF");

				try {
					const result = await AdminRepository.claimPlaceholder({
						placeholderUserId: body.placeholderUserId,
						userId: body.user,
					});

					if (result.error !== null) {
						errorToast(`Claiming failed. Reason: ${result.error}`);
					}

					for (const season of result.skillSeasons) {
						await refreshUserSkills(season);
						clearCachedTeamLeaderboards(season);
					}
				} catch (err) {
					if (errorIsSqliteForeignKeyConstraintFailure(err)) {
						errorToast("Placeholder has data preventing the claim");
					}

					throw err;
				}

				clearAllTournamentDataCache();

				message = "Placeholder claimed";
				break;
			}
			case "REFRESH": {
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

				message = "Plus tiers refreshed";
				break;
			}
			case "FORCE_PATRON": {
				requireRole("ADMIN");

				await AdminRepository.forcePatron({
					id: body.user,
					patronStartedAt: new Date(),
					patronTier: Number(body.patronTier),
					patronExpiresAt: body.patronExpiresAt,
				});

				message = "Patron status updated";
				break;
			}
			case "ARTIST": {
				requireRole("STAFF");

				await AdminRepository.makeArtistByUserId(body.user);

				message = "Artist permissions given";
				break;
			}
			case "VIDEO_ADDER": {
				requireRole("STAFF");

				await AdminRepository.makeVideoAdderByUserId(body.user);

				message = "VoD adder permissions given";
				break;
			}
			case "PUBLIC_MAP_NOTE_ADDER": {
				requireRole("STAFF");

				await AdminRepository.makePublicMapNoteAdderByUserId(body.user);

				message = "Public map note permissions given";
				break;
			}
			case "TOURNAMENT_ORGANIZER": {
				requireRole("ADMIN");

				await AdminRepository.makeTournamentOrganizerByUserId(body.user);

				message = "Tournament permissions given";
				break;
			}
			case "LINK_PLAYER": {
				requireRole("STAFF");

				await AdminRepository.linkUserAndPlayer({
					userId: body.user,
					playerId: body.playerId,
				});
				clearXPLeaderboardCaches();

				message = "Linked user and player";
				break;
			}
			case "BAN_USER": {
				requireRole("STAFF");

				const bannedUser = notFoundIfNullish(
					await UserRepository.findLeanById(body.user),
				);
				const banExpiresAt = body.expiresAt ?? null;

				await AdminRepository.banUser({
					bannedReason: body.reason ?? null,
					userId: body.user,
					banned: banExpiresAt ?? 1,
					bannedByUserId: user.id,
				});

				await Bans.refresh();
				await refreshApiTokensCache();

				void LinkedRoles.syncUsers([body.user]);

				sendUserBannedWebhook({
					bannedUser,
					bannedBy: user,
					reason: body.reason ?? null,
					expiresAt: banExpiresAt,
				});

				message = "User banned";
				break;
			}
			case "UNBAN_USER": {
				requireRole("STAFF");

				const unbannedUser = notFoundIfNullish(
					await UserRepository.findLeanById(body.user),
				);

				await AdminRepository.unbanUser({
					userId: body.user,
					unbannedByUserId: user.id,
				});

				await Bans.refresh();

				void LinkedRoles.syncUsers([body.user]);

				sendUserUnbannedWebhook({
					unbannedUser,
					unbannedBy: user,
				});

				message = "User unbanned";
				break;
			}
			case "UPDATE_FRIEND_CODE": {
				requireRole("STAFF");

				await UserRepository.insertFriendCode({
					friendCode: normalizeFriendCode(body.friendCode),
					submitterUserId: user.id,
					userId: body.user,
				});

				message = "Friend code updated";
				break;
			}
			case "TURN_OFF_NO_SCREEN": {
				requireRole("STAFF");

				const wasOn = await MatchProfileRepository.disableNoScreenByUserId(
					body.user,
				);
				errorToastIfFalsy(
					wasOn,
					"The user is not avoiding Splattercolor Screen",
				);

				await refreshSendouQInstance();

				message = "Avoiding Splattercolor Screen turned off";
				break;
			}
			case "VALIDATE_IMAGES": {
				requireRole("STAFF");

				for (const imageId of body.imageIds) {
					const image = badRequestIfFalsy(
						await ImageRepository.findById(imageId),
					);

					await ImageRepository.validateById(imageId);

					if (image.tournamentId) {
						clearTournamentDataCache(image.tournamentId);
					}
				}

				message =
					body.imageIds.length === 1 ? "Image approved" : "Images approved";
				break;
			}
			case "REJECT_IMAGE": {
				requireRole("STAFF");

				await ImageRepository.deleteById(body.imageId);

				message = "The image was deleted";
				break;
			}
			case "API_ACCESS": {
				requireRole("ADMIN");

				await AdminRepository.makeApiAccesserByUserId(body.user);

				message = "API access granted";
				break;
			}
			case "REMOVE_CHAT_CUSTOM_IMAGE": {
				requireRole("STAFF");

				const fileName = notFoundIfNullish(
					await ChatCustomImageRepository.removeByModerator(body.customImageId),
				);
				await deleteFromS3([fileName]);

				message = "Removed";
				break;
			}
			default: {
				assertUnreachable(body);
			}
		}

		successToast(message);
	},
);
