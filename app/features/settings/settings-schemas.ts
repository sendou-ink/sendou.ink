import * as v from "valibot";
import {
	CUSTOM_EMOTE_NAME_MAX_LENGTH,
	CUSTOM_EMOTE_NAME_MIN_LENGTH,
	CUSTOM_STICKER_NAME_MAX_LENGTH,
} from "~/features/chat/chat-constants";
import * as Shortcodes from "~/features/chat/core/Shortcodes";
import { customImageValue } from "~/features/chat/custom-chat-image";
import {
	customField,
	hidden,
	idConstant,
	select,
	stringConstant,
	textField,
	toggle,
} from "~/form/fields";
import { _action, id, revalidateRoot, themeInputSchema } from "~/utils/schema";

export const customThemeSchema = v.object({
	_action: stringConstant("UPDATE_CUSTOM_THEME"),
	newValue: hidden(v.nullable(themeInputSchema), null),
	revalidateRoot,
});

export const clockFormatSchema = v.object({
	_action: stringConstant("UPDATE_CLOCK_FORMAT"),
	newValue: select({
		label: "labels.clockFormat",
		items: [
			{ value: "auto", label: "options.clockFormat.auto" },
			{ value: "24h", label: "options.clockFormat.24h" },
			{ value: "12h", label: "options.clockFormat.12h" },
		],
	}),
});

export const disableBuildAbilitySortingSchema = v.object({
	_action: stringConstant("UPDATE_DISABLE_BUILD_ABILITY_SORTING"),
	newValue: toggle({
		label: "labels.disableBuildAbilitySorting",
		bottomText: "bottomTexts.disableBuildAbilitySorting",
	}),
});

export const disallowScrimPickupsFromUntrustedSchema = v.object({
	_action: stringConstant("DISALLOW_SCRIM_PICKUPS_FROM_UNTRUSTED"),
	newValue: toggle({
		label: "labels.disallowScrimPickupsFromUntrusted",
		bottomText: "bottomTexts.disallowScrimPickupsFromUntrusted",
	}),
});

export const spoilerFreeModeSchema = v.object({
	_action: stringConstant("UPDATE_SPOILER_FREE_MODE"),
	newValue: toggle({
		label: "labels.spoilerFreeMode",
		bottomText: "bottomTexts.spoilerFreeMode",
	}),
});

export const voicePushToTalkSchema = v.object({
	_action: stringConstant("UPDATE_VOICE_PUSH_TO_TALK"),
	newValue: toggle({
		label: "labels.voicePushToTalk",
		bottomText: "bottomTexts.voicePushToTalk",
	}),
});

export const newHomePageSchema = v.object({
	_action: stringConstant("UPDATE_NEW_HOME_PAGE"),
	newValue: toggle({
		label: "labels.newHomePage",
		bottomText: "bottomTexts.newHomePage",
	}),
});

export const weaponReportDefaultOpenSchema = v.object({
	_action: stringConstant("UPDATE_WEAPON_REPORT_DEFAULT_OPEN"),
	newValue: v.boolean(),
});

const chatStickerName = () =>
	textField({
		label: "labels.stickerName",
		maxLength: CUSTOM_STICKER_NAME_MAX_LENGTH,
	});

export const addChatStickerSchema = v.object({
	_action: stringConstant("ADD_CHAT_STICKER"),
	image: customField({ initialValue: null }, customImageValue("STICKER")),
	name: chatStickerName(),
});

export const renameChatStickerSchema = v.object({
	_action: stringConstant("RENAME_CHAT_STICKER"),
	stickerId: idConstant(),
	name: chatStickerName(),
});

const deleteChatStickerSchema = v.object({
	_action: _action("DELETE_CHAT_STICKER"),
	stickerId: id,
});

/** Lowercased as typed (and by the action), as shortcodes are matched lowercase. A `toLowerCase` transform would hide the field's errors behind the action union. */
const chatEmoteName = () =>
	textField({
		label: "labels.emoteName",
		bottomText: "bottomTexts.emoteName",
		minLength: CUSTOM_EMOTE_NAME_MIN_LENGTH,
		maxLength: CUSTOM_EMOTE_NAME_MAX_LENGTH,
		validate: {
			func: Shortcodes.isValidCustomName,
			message: "forms:errors.emoteName",
		},
		transformValue: (value) => value.toLowerCase(),
	});

export const addChatEmoteSchema = v.object({
	_action: stringConstant("ADD_CHAT_EMOTE"),
	image: customField({ initialValue: null }, customImageValue("EMOTE")),
	name: chatEmoteName(),
});

export const renameChatEmoteSchema = v.object({
	_action: stringConstant("RENAME_CHAT_EMOTE"),
	emoteId: idConstant(),
	name: chatEmoteName(),
});

const deleteChatEmoteSchema = v.object({
	_action: _action("DELETE_CHAT_EMOTE"),
	emoteId: id,
});

export const settingsEditSchema = v.union([
	customThemeSchema,
	disableBuildAbilitySortingSchema,
	disallowScrimPickupsFromUntrustedSchema,
	spoilerFreeModeSchema,
	voicePushToTalkSchema,
	newHomePageSchema,
	clockFormatSchema,
	weaponReportDefaultOpenSchema,
	addChatStickerSchema,
	renameChatStickerSchema,
	deleteChatStickerSchema,
	addChatEmoteSchema,
	renameChatEmoteSchema,
	deleteChatEmoteSchema,
]);
