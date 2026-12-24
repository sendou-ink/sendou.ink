"use server";

import { reload } from "@solidjs/web";
import * as v from "valibot";
import type { ChatCustomImageKind } from "~/db/tables";
import type { UserPreferences } from "~/db/tables-json";
import * as weaponLandingQueries from "~/features/build-analyzer/api/weapon-landing-queries";
import * as chatQueries from "~/features/chat/api/chat-queries";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { CUSTOM_IMAGE_LIMITS } from "~/features/chat/chat-constants";
import { uploadCustomChatImage } from "~/features/chat/custom-chat-image.server";
import * as feedQueries from "~/features/feed/api/feed-queries";
import * as frontPageQueries from "~/features/front-page/api/front-page-queries";
import * as rootQueries from "~/features/layout/api/root-queries";
import * as lfgQueries from "~/features/lfg/api/lfg-queries";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as sqQueries from "~/features/sendouq/api/q-queries";
import { cancelActiveGroupLikes } from "~/features/sendouq/core/likes.server";
import {
	refreshSendouQInstance,
	SendouQ,
} from "~/features/sendouq/core/SendouQ.server";
import {
	SENDOUQ_LOOKING_CHANNEL,
	sqGroupChannel,
} from "~/features/sendouq/q-constants";
import * as teamQueries from "~/features/team/api/team-queries";
import * as ThemePalette from "~/features/theme/core/ThemePalette";
import * as userBuildQueries from "~/features/user-page/api/user-build-queries";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { isSupporter } from "~/modules/permissions/utils";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { updateMatchProfileSchema } from "../match-profile-schemas";
import {
	addChatEmoteSchema,
	addChatStickerSchema,
	clockFormatSchema,
	customThemeSchema,
	disableBuildAbilitySortingSchema,
	disallowScrimPickupsFromUntrustedSchema,
	newHomePageSchema,
	renameChatEmoteSchema,
	renameChatStickerSchema,
	spoilerFreeModeSchema,
	voicePushToTalkSchema,
} from "../settings-schemas";
import * as queries from "./settings-queries";

const OWN_CUSTOM_IMAGE_KEYS = [
	queries.ownChatImages.key,
	chatQueries.ownCustomChatImages.key,
];

/** Saves the viewer's custom theme, or clears it with `null`. For supporters only. */
export const updateCustomTheme = defineMutation(
	customThemeSchema,
	async (newValue, { user }) => {
		if (!isSupporter(user)) {
			errorToast("Custom themes are for supporters only");
		}

		await UserRepository.updateOwnCustomTheme(
			newValue ? ThemePalette.build(newValue) : null,
		);

		return reload({
			revalidate: [
				rootQueries.viewer.key,
				userPageQueries.userPageLayout.key,
				userPageQueries.userWidgets.key,
			],
		});
	},
);

/** Saves whether the viewer's builds keep their abilities in the order they were added. */
export const updateDisableBuildAbilitySorting = defineFormMutation(
	disableBuildAbilitySortingSchema,
	({ newValue }) =>
		updatePreferences({ disableBuildAbilitySorting: newValue }, [
			userBuildQueries.userBuilds.key,
		]),
);

/** Saves whether scrim pickups of the viewer's posts are limited to trusted users. */
export const updateDisallowScrimPickupsFromUntrusted = defineFormMutation(
	disallowScrimPickupsFromUntrustedSchema,
	({ newValue }) =>
		updatePreferences({ disallowScrimPickupsFromUntrusted: newValue }),
);

/** Saves whether the viewer hides tournament results they haven't seen yet. */
export const updateSpoilerFreeMode = defineFormMutation(
	spoilerFreeModeSchema,
	({ newValue }) => updatePreferences({ spoilerFreeMode: newValue }),
);

/** Saves whether the viewer talks in voice chats with push to talk, from the settings or a voice chat itself. */
export const updateVoicePushToTalk = defineFormMutation(
	voicePushToTalkSchema,
	({ newValue }) => updatePreferences({ voicePushToTalk: newValue }),
);

/** Saves whether the viewer's front page is the feed. For feed testers only. */
export const updateNewHomePage = defineFormMutation(
	newHomePageSchema,
	({ newValue }) => {
		requireRole("FEED_TESTER");

		return updatePreferences({ newHomePage: newValue }, [
			feedQueries.feedPage.key,
		]);
	},
);

/** Saves how times are shown to the viewer, 12 or 24 hour clock or by their locale. */
export const updateClockFormat = defineFormMutation(
	clockFormatSchema,
	({ newValue }) => updatePreferences({ clockFormat: newValue }),
);

/** Saves whether a match page's weapon reporter starts open for the viewer, as they last left it. */
export const updateWeaponReportDefaultOpen = defineMutation(
	v.boolean(),
	(newValue) => updatePreferences({ weaponReportDefaultOpen: newValue }),
);

/** Saves the viewer's match profile, shown to the SendouQ groups they meet. */
export const updateMatchProfile = defineFormMutation(
	updateMatchProfileSchema,
	async (values, { user }) => {
		const { mapModePreferencesChanged } =
			await MatchProfileRepository.updateOwnMatchProfile({
				mapModePreferences: values.mapModePreferences,
				vc: values.vc,
				languages: values.languages,
				weaponPool: values.weaponPool,
			});

		// challenges are based on the preferences shown at the time, so changing them undoes pending ones
		const likesCancelled = mapModePreferencesChanged
			? await cancelActiveGroupLikes(user.id)
			: false;

		if (!likesCancelled) {
			await showMatchProfileToOthers(user.id);
		}

		return reload({
			revalidate: [
				queries.matchProfile.key,
				lfgQueries.lfgPosts.key,
				lfgQueries.lfgPostForm.key,
				frontPageQueries.ownWeaponPool.key,
				weaponLandingQueries.ownPoolWeaponIds.key,
				// builds are ordered by the weapon pool
				userBuildQueries.userBuilds.key,
				userPageQueries.userWidgets.key,
				teamQueries.teamLayout.key,
				rootQueries.viewer.key,
			],
		});
	},
);

/** Enables avoiding Splattercolor Screen, confirmed by the viewer's acknowledgement. Only staff can turn it off. */
export const enableNoScreen = defineMutation(v.void(), async (_, { user }) => {
	await MatchProfileRepository.enableOwnNoScreen();
	await resolveNotifications({
		userIds: [user.id],
		type: "NO_SCREEN_REENABLE",
	});

	await showMatchProfileToOthers(user.id);

	return reload({
		revalidate: [queries.matchProfile.key, sqQueries.sqStreams.key],
	});
});

/** Uploads a custom chat sticker of the viewer. For supporters only. */
export const addChatSticker = defineFormMutation(
	addChatStickerSchema,
	async ({ image, name }, { user }) => {
		errorToastIfFalsy(
			isSupporter(user),
			"Custom stickers are for supporters only",
		);
		await requireRoomForCustomImage({ userId: user.id, kind: "STICKER" });

		const fileName = await uploadCustomChatImage({
			dataUrl: image,
			userId: user.id,
			kind: "STICKER",
		});
		await ChatCustomImageRepository.insert({
			userId: user.id,
			kind: "STICKER",
			fileName,
			name,
		});

		return reload({ revalidate: OWN_CUSTOM_IMAGE_KEYS });
	},
);

/** Renames a custom chat sticker of the viewer. */
export const renameChatSticker = defineFormMutation(
	renameChatStickerSchema,
	async ({ stickerId, name }) => {
		errorToastIfFalsy(
			await ChatCustomImageRepository.updateOwnName({
				id: stickerId,
				kind: "STICKER",
				name,
			}),
			"Sticker not found",
			{ revalidate: OWN_CUSTOM_IMAGE_KEYS },
		);

		return reload({ revalidate: OWN_CUSTOM_IMAGE_KEYS });
	},
);

/** Deletes a custom chat sticker of the viewer. */
export const deleteChatSticker = defineMutation(id, async (stickerId) => {
	errorToastIfFalsy(
		await ChatCustomImageRepository.deleteOwnById({
			id: stickerId,
			kind: "STICKER",
		}),
		"Sticker not found",
		{ revalidate: OWN_CUSTOM_IMAGE_KEYS },
	);

	return reload({ revalidate: OWN_CUSTOM_IMAGE_KEYS });
});

/** Uploads a custom chat emote of the viewer, its name lowercased and unique among their emotes. For supporters only. */
export const addChatEmote = defineFormMutation(
	addChatEmoteSchema,
	async ({ image, name: typedName }, { user }) => {
		errorToastIfFalsy(
			isSupporter(user),
			"Custom emotes are for supporters only",
		);
		await requireRoomForCustomImage({ userId: user.id, kind: "EMOTE" });
		const name = typedName.toLowerCase();
		if (
			await ChatCustomImageRepository.isEmoteNameTaken({
				userId: user.id,
				name,
			})
		) {
			return emoteNameTaken();
		}

		const fileName = await uploadCustomChatImage({
			dataUrl: image,
			userId: user.id,
			kind: "EMOTE",
		});
		await ChatCustomImageRepository.insert({
			userId: user.id,
			kind: "EMOTE",
			fileName,
			name,
		});

		return reload({ revalidate: OWN_CUSTOM_IMAGE_KEYS });
	},
);

/** Renames a custom chat emote of the viewer, the new name unique among their emotes. */
export const renameChatEmote = defineFormMutation(
	renameChatEmoteSchema,
	async ({ emoteId, name: typedName }, { user }) => {
		const name = typedName.toLowerCase();
		if (
			await ChatCustomImageRepository.isEmoteNameTaken({
				userId: user.id,
				name,
				exceptId: emoteId,
			})
		) {
			return emoteNameTaken();
		}

		errorToastIfFalsy(
			await ChatCustomImageRepository.updateOwnName({
				id: emoteId,
				kind: "EMOTE",
				name,
			}),
			"Emote not found",
			{ revalidate: OWN_CUSTOM_IMAGE_KEYS },
		);

		return reload({ revalidate: OWN_CUSTOM_IMAGE_KEYS });
	},
);

/** Deletes a custom chat emote of the viewer. */
export const deleteChatEmote = defineMutation(id, async (emoteId) => {
	errorToastIfFalsy(
		await ChatCustomImageRepository.deleteOwnById({
			id: emoteId,
			kind: "EMOTE",
		}),
		"Emote not found",
		{ revalidate: OWN_CUSTOM_IMAGE_KEYS },
	);

	return reload({ revalidate: OWN_CUSTOM_IMAGE_KEYS });
});

async function updatePreferences(
	preferences: UserPreferences,
	changedKeys: string[] = [],
) {
	await UserRepository.updateOwnPreferences(preferences);

	return reload({ revalidate: [rootQueries.viewer.key, ...changedKeys] });
}

function emoteNameTaken() {
	return fieldErrors({ name: "forms:errors.emoteNameTaken" });
}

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
