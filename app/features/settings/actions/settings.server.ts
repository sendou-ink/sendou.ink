import type { ChatCustomImageKind } from "~/db/tables";
import { requireUser } from "~/features/auth/core/user.server";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { CUSTOM_IMAGE_LIMITS } from "~/features/chat/chat-constants";
import { uploadCustomChatImage } from "~/features/chat/custom-chat-image.server";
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

const EMOTE_NAME_TAKEN = {
	fieldErrors: { name: "forms:errors.emoteNameTaken" },
};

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
				await requireRoomForCustomImage({ userId: user.id, kind: "STICKER" });

				const fileName = await uploadCustomChatImage({
					dataUrl: body.image,
					userId: user.id,
					kind: "STICKER",
				});
				await ChatCustomImageRepository.insert({
					userId: user.id,
					kind: "STICKER",
					fileName,
					name: body.name,
				});
				break;
			}
			case "RENAME_CHAT_STICKER": {
				errorToastIfFalsy(
					await ChatCustomImageRepository.updateOwnName({
						id: body.stickerId,
						kind: "STICKER",
						name: body.name,
					}),
					"Sticker not found",
				);
				break;
			}
			case "DELETE_CHAT_STICKER": {
				errorToastIfFalsy(
					await ChatCustomImageRepository.deleteOwnById({
						id: body.stickerId,
						kind: "STICKER",
					}),
					"Sticker not found",
				);
				break;
			}
			case "ADD_CHAT_EMOTE": {
				errorToastIfFalsy(
					isSupporter(user),
					"Custom emotes are for supporters only",
				);
				await requireRoomForCustomImage({ userId: user.id, kind: "EMOTE" });
				const name = body.name.toLowerCase();
				if (
					await ChatCustomImageRepository.isEmoteNameTaken({
						userId: user.id,
						name,
					})
				) {
					return EMOTE_NAME_TAKEN;
				}

				const fileName = await uploadCustomChatImage({
					dataUrl: body.image,
					userId: user.id,
					kind: "EMOTE",
				});
				await ChatCustomImageRepository.insert({
					userId: user.id,
					kind: "EMOTE",
					fileName,
					name,
				});
				break;
			}
			case "RENAME_CHAT_EMOTE": {
				const name = body.name.toLowerCase();
				if (
					await ChatCustomImageRepository.isEmoteNameTaken({
						userId: user.id,
						name,
						exceptId: body.emoteId,
					})
				) {
					return EMOTE_NAME_TAKEN;
				}

				errorToastIfFalsy(
					await ChatCustomImageRepository.updateOwnName({
						id: body.emoteId,
						kind: "EMOTE",
						name,
					}),
					"Emote not found",
				);
				break;
			}
			case "DELETE_CHAT_EMOTE": {
				errorToastIfFalsy(
					await ChatCustomImageRepository.deleteOwnById({
						id: body.emoteId,
						kind: "EMOTE",
					}),
					"Emote not found",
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

async function requireRoomForCustomImage({
	userId,
	kind,
}: {
	userId: number;
	kind: ChatCustomImageKind;
}) {
	const { maxCount } = CUSTOM_IMAGE_LIMITS[kind];
	errorToastIfFalsy(
		(await ChatCustomImageRepository.countByUserId({ userId, kind })) <
			maxCount,
		`You can have at most ${maxCount} custom ${kind === "EMOTE" ? "emotes" : "stickers"}`,
	);
}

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
