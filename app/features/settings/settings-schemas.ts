import * as v from "valibot";
import * as NavShortcuts from "~/components/layout/NavShortcuts";
import {
	CUSTOM_EMOTE_NAME_MAX_LENGTH,
	CUSTOM_EMOTE_NAME_MIN_LENGTH,
	CUSTOM_STICKER_NAME_MAX_LENGTH,
} from "~/features/chat/chat-constants";
import * as Shortcodes from "~/features/chat/core/Shortcodes";
import { customImageValue } from "~/features/chat/custom-chat-image";
import {
	customField,
	idConstant,
	select,
	textField,
	toggle,
} from "~/form/fields";
import { themeInputSchema } from "~/utils/schema";
import { QUICK_ACCESS_MAX_COUNT } from "./settings-constants";

export const customThemeSchema = v.nullable(themeInputSchema);

export const clockFormatSchema = v.object({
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
	newValue: toggle({
		label: "labels.disableBuildAbilitySorting",
		bottomText: "bottomTexts.disableBuildAbilitySorting",
	}),
});

export const disallowScrimPickupsFromUntrustedSchema = v.object({
	newValue: toggle({
		label: "labels.disallowScrimPickupsFromUntrusted",
		bottomText: "bottomTexts.disallowScrimPickupsFromUntrusted",
	}),
});

export const spoilerFreeModeSchema = v.object({
	newValue: toggle({
		label: "labels.spoilerFreeMode",
		bottomText: "bottomTexts.spoilerFreeMode",
	}),
});

export const voicePushToTalkSchema = v.object({
	newValue: toggle({
		label: "labels.voicePushToTalk",
		bottomText: "bottomTexts.voicePushToTalk",
	}),
});

/** `null` = back to the default icons */
export const quickAccessSchema = v.nullable(
	v.pipe(
		v.array(v.custom<NavShortcuts.Key>(NavShortcuts.isKey)),
		v.maxLength(QUICK_ACCESS_MAX_COUNT),
		v.check((keys) => new Set(keys).size === keys.length),
	),
);

const chatStickerName = () =>
	textField({
		label: "labels.stickerName",
		maxLength: CUSTOM_STICKER_NAME_MAX_LENGTH,
	});

export const addChatStickerSchema = v.object({
	image: customField({ initialValue: null }, customImageValue("STICKER")),
	name: chatStickerName(),
});

export const renameChatStickerSchema = v.object({
	stickerId: idConstant(),
	name: chatStickerName(),
});

/** Lowercased as typed (and by the mutation), as shortcodes are matched lowercase. A `toLowerCase` transform would hide the field's errors behind the mutation's union. */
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
	image: customField({ initialValue: null }, customImageValue("EMOTE")),
	name: chatEmoteName(),
});

export const renameChatEmoteSchema = v.object({
	emoteId: idConstant(),
	name: chatEmoteName(),
});
