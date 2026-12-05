import * as v from "valibot";
import {
	imageExtensionFromMagicBytes,
	maxDataUrlLength,
} from "~/features/img-upload/image-signature";
import { CUSTOM_STICKER_MAX_BYTES } from "./chat-constants";

/** Custom stickers are stored as uploaded, so an animated GIF, PNG or WebP keeps its animation. */
const CUSTOM_STICKER_DATA_URL_PREFIX_REGEX =
	/^data:image\/(gif|png|webp);base64,/;

export const CUSTOM_STICKER_ACCEPT = "image/gif, image/png, image/webp";

const CUSTOM_STICKER_TOO_LARGE_ERROR = "forms:errors.stickerTooLarge";
const CUSTOM_STICKER_FORMAT_ERROR = "forms:errors.stickerFormat";

/** The picked file as a base64 data URL, required. */
export const customStickerImageValue = v.nonNullable(
	v.pipe(
		v.string(),
		v.maxLength(
			maxDataUrlLength(CUSTOM_STICKER_MAX_BYTES),
			CUSTOM_STICKER_TOO_LARGE_ERROR,
		),
		v.regex(CUSTOM_STICKER_DATA_URL_PREFIX_REGEX, CUSTOM_STICKER_FORMAT_ERROR),
	),
	"forms:errors.required",
);

/** Why a picked file can't be a custom sticker (a translation key), `null` when it can. Checks the real format, not the file name. */
export async function customStickerFileError(file: File) {
	if (file.size > CUSTOM_STICKER_MAX_BYTES) {
		return CUSTOM_STICKER_TOO_LARGE_ERROR;
	}

	const extension = imageExtensionFromMagicBytes(
		new Uint8Array(await file.slice(0, 16).arrayBuffer()),
	);
	if (!extension || extension === "jpeg") return CUSTOM_STICKER_FORMAT_ERROR;

	return null;
}
