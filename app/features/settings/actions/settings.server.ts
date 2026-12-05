import { requireUser } from "~/features/auth/core/user.server";
import * as ChatStickerRepository from "~/features/chat/ChatStickerRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { CUSTOM_STICKER_MAX_COUNT } from "~/features/chat/chat-constants";
import { uploadCustomStickerImage } from "~/features/chat/custom-sticker-image.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { cancelActiveGroupLikes } from "~/features/sendouq/core/likes.server";
import {
	refreshSendouQInstance,
	SendouQ,
} from "~/features/sendouq/core/SendouQ.server";
import {
	SENDOUQ_LOOKING_CHANNEL,
	sqGroupChannel,
} from "~/features/sendouq/q-constants";
import * as ThemePalette from "~/features/theme/core/ThemePalette";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineAction } from "~/form/define-action.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { isSupporter } from "~/modules/permissions/utils";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import { assertUnreachable } from "~/utils/types";
import { settingsActionSchema } from "../settings-schemas.server";

export const action = defineAction(
	{ body: settingsActionSchema },
	async ({ body }) => {
		const user = requireUser();

		switch (body._action) {
			case "UPDATE_CUSTOM_THEME": {
				if (!isSupporter(user)) {
					errorToast("Custom themes are for supporters only");
				}

				const clampedTheme = body.newValue
					? ThemePalette.build(body.newValue)
					: null;

				await UserRepository.updateOwnCustomTheme(clampedTheme);
				break;
			}
			case "UPDATE_DISABLE_BUILD_ABILITY_SORTING": {
				await UserRepository.updateOwnPreferences({
					disableBuildAbilitySorting: body.newValue,
				});
				break;
			}
			case "DISALLOW_SCRIM_PICKUPS_FROM_UNTRUSTED": {
				await UserRepository.updateOwnPreferences({
					disallowScrimPickupsFromUntrusted: body.newValue,
				});
				break;
			}
			case "UPDATE_SPOILER_FREE_MODE": {
				await UserRepository.updateOwnPreferences({
					spoilerFreeMode: body.newValue,
				});
				break;
			}
			case "UPDATE_VOICE_PUSH_TO_TALK": {
				await UserRepository.updateOwnPreferences({
					voicePushToTalk: body.newValue,
				});
				break;
			}
			case "UPDATE_NEW_HOME_PAGE": {
				requireRole("FEED_TESTER");

				await UserRepository.updateOwnPreferences({
					newHomePage: body.newValue,
				});
				break;
			}
			case "UPDATE_CLOCK_FORMAT": {
				await UserRepository.updateOwnPreferences({
					clockFormat: body.newValue,
				});
				break;
			}
			case "UPDATE_WEAPON_REPORT_DEFAULT_OPEN": {
				await UserRepository.updateOwnPreferences({
					weaponReportDefaultOpen: body.newValue,
				});
				break;
			}
			case "UPDATE_MATCH_PROFILE": {
				const { mapModePreferencesChanged } =
					await MatchProfileRepository.updateOwnMatchProfile({
						mapModePreferences: body.mapModePreferences,
						vc: body.vc,
						languages: body.languages,
						weaponPool: body.weaponPool,
					});

				// challenges are based on the preferences shown at the time, so changing them undoes pending ones
				const likesCancelled = mapModePreferencesChanged
					? await cancelActiveGroupLikes(user.id)
					: false;

				if (!likesCancelled) {
					await showMatchProfileToOthers(user.id);
				}
				break;
			}
			case "ENABLE_NO_SCREEN": {
				await MatchProfileRepository.enableOwnNoScreen();
				await resolveNotifications({
					userIds: [user.id],
					type: "NO_SCREEN_REENABLE",
				});

				await showMatchProfileToOthers(user.id);
				break;
			}
			case "ADD_CHAT_STICKER": {
				errorToastIfFalsy(
					isSupporter(user),
					"Custom stickers are for supporters only",
				);
				errorToastIfFalsy(
					(await ChatStickerRepository.countByUserId(user.id)) <
						CUSTOM_STICKER_MAX_COUNT,
					`You can have at most ${CUSTOM_STICKER_MAX_COUNT} custom stickers`,
				);

				const fileName = await uploadCustomStickerImage({
					dataUrl: body.image,
					userId: user.id,
				});
				await ChatStickerRepository.insert({
					userId: user.id,
					fileName,
					name: body.name,
				});
				break;
			}
			case "RENAME_CHAT_STICKER": {
				errorToastIfFalsy(
					await ChatStickerRepository.updateOwnName({
						id: body.stickerId,
						name: body.name,
					}),
					"Sticker not found",
				);
				break;
			}
			case "DELETE_CHAT_STICKER": {
				// XXX: staff moderation of custom stickers (/admin lookup by id, removal hidden from history), see the task note
				errorToastIfFalsy(
					await ChatStickerRepository.deleteOwnById(body.stickerId),
					"Sticker not found",
				);
				break;
			}
			default: {
				assertUnreachable(body);
			}
		}

		return null;
	},
);

/** SendouQ pages serve group members from the in-memory instance, so a match profile change stays invisible to everyone else till it is rebuilt. */
async function showMatchProfileToOthers(userId: number) {
	const ownGroup = SendouQ.findOwnGroup(userId);
	if (!ownGroup) return;

	await refreshSendouQInstance();

	ChatSystemMessage.send([
		{ channel: sqGroupChannel(ownGroup.id) },
		{ channel: SENDOUQ_LOOKING_CHANNEL },
	]);
}
