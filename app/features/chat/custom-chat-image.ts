import * as v from "valibot";
import type { ChatCustomImageKind } from "~/db/tables";
import {
	imageExtensionFromMagicBytes,
	maxDataUrlLength,
} from "~/features/img-upload/image-signature";
import { CUSTOM_IMAGE_LIMITS } from "./chat-constants";

/** Custom stickers and emotes are stored as uploaded, so an animated GIF, PNG or WebP keeps its animation. */
const CUSTOM_IMAGE_DATA_URL_PREFIX_REGEX =
	/^data:image\/(gif|png|webp);base64,/;

export const CUSTOM_IMAGE_ACCEPT = "image/gif, image/png, image/webp";

const ERRORS = {
	STICKER: {
		tooLarge: "forms:errors.stickerTooLarge",
		format: "forms:errors.stickerFormat",
	},
	EMOTE: {
		tooLarge: "forms:errors.emoteTooLarge",
		format: "forms:errors.emoteFormat",
	},
} as const;

/** The picked file of a custom sticker or emote as a base64 data URL, required. */
export function customImageValue(kind: ChatCustomImageKind) {
	return v.nonNullable(
		v.pipe(
			v.string(),
			v.maxLength(
				maxDataUrlLength(CUSTOM_IMAGE_LIMITS[kind].maxBytes),
				ERRORS[kind].tooLarge,
			),
			v.regex(CUSTOM_IMAGE_DATA_URL_PREFIX_REGEX, ERRORS[kind].format),
		),
		"forms:errors.required",
	);
}

/** Why a picked file can't be a custom sticker or emote (a translation key), `null` when it can. Checks the real format, not the file name. */
export async function customImageFileError(
	file: File,
	kind: ChatCustomImageKind,
) {
	if (file.size > CUSTOM_IMAGE_LIMITS[kind].maxBytes) {
		return ERRORS[kind].tooLarge;
	}

	const extension = imageExtensionFromMagicBytes(
		new Uint8Array(await file.slice(0, 16).arrayBuffer()),
	);
	if (!extension || extension === "jpeg") return ERRORS[kind].format;

	return null;
}
