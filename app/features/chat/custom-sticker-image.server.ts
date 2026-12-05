import { dataUrlToImageBuffer } from "~/features/img-upload/image-bytes.server";
import { uploadImmutableToS3 } from "~/features/img-upload/s3.server";
import { shortNanoid } from "~/utils/id";
import { errorToastIfFalsy } from "~/utils/remix.server";
import { CUSTOM_STICKER_MAX_BYTES } from "./chat-constants";

const ALLOWED_CUSTOM_STICKER_EXTENSIONS = ["gif", "png", "webp"] as const;

/**
 * Uploads a custom sticker's image as is (an animation stays animated) and returns its file name.
 * The name is random rather than derived from the sticker's id: dev and e2e databases are reset
 * against a shared bucket, where ids repeat and an immutable file must never be overwritten.
 */
export async function uploadCustomStickerImage({
	dataUrl,
	userId,
}: {
	dataUrl: string;
	userId: number;
}) {
	const { buffer, extension } = dataUrlToImageBuffer(
		dataUrl,
		ALLOWED_CUSTOM_STICKER_EXTENSIONS,
	);
	errorToastIfFalsy(
		buffer.length <= CUSTOM_STICKER_MAX_BYTES,
		"Sticker image is too large",
	);

	const fileName = `chat-sticker-${userId}-${Date.now()}-${shortNanoid()}.${extension}`;
	await uploadImmutableToS3({
		key: fileName,
		body: buffer,
		contentType: `image/${extension}`,
	});

	return fileName;
}
