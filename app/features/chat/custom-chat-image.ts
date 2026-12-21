import * as v from "valibot";
import type { ChatCustomImageKind } from "~/db/tables";
import {
	type ImageExtension,
	imageExtensionFromDataUrl,
	imageExtensionFromMagicBytes,
	maxDataUrlLength,
} from "~/features/img-upload/image-signature";
import { CUSTOM_IMAGE_LIMITS } from "./chat-constants";

/** Custom stickers and emotes are stored as uploaded, so an animated GIF, PNG or WebP keeps its animation. */
export const CUSTOM_IMAGE_EXTENSIONS: ReadonlyArray<ImageExtension> = [
	"gif",
	"png",
	"webp",
];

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

/** The picked file of a custom sticker or emote as a base64 data URL, required. Its format is read from the bytes, not the mime type the browser labeled it with. */
export function customImageValue(kind: ChatCustomImageKind) {
	return v.nonNullable(
		v.pipe(
			v.string(),
			v.maxLength(
				maxDataUrlLength(CUSTOM_IMAGE_LIMITS[kind].maxBytes),
				ERRORS[kind].tooLarge,
			),
			v.check(isCustomImageDataUrl, ERRORS[kind].format),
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
	if (!isCustomImageExtension(extension)) return ERRORS[kind].format;

	return null;
}

function isCustomImageDataUrl(dataUrl: string) {
	return isCustomImageExtension(imageExtensionFromDataUrl(dataUrl));
}

function isCustomImageExtension(extension: ImageExtension | null) {
	return extension !== null && CUSTOM_IMAGE_EXTENSIONS.includes(extension);
}
