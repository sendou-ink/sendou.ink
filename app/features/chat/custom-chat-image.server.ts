import type { ChatCustomImageKind } from "~/db/tables";
import { dataUrlToImageBuffer } from "~/features/img-upload/image-bytes.server";
import { uploadImmutableToS3 } from "~/features/img-upload/s3.server";
import { shortNanoid } from "~/utils/id";
import { errorToastIfFalsy } from "~/utils/remix.server";
import { CUSTOM_IMAGE_LIMITS } from "./chat-constants";

const ALLOWED_CUSTOM_IMAGE_EXTENSIONS = ["gif", "png", "webp"] as const;

/**
 * Uploads a custom sticker's or emote's image as is (an animation stays animated) and returns its file name.
 * The name is random rather than derived from the id: dev and e2e databases are reset against a shared
 * bucket, where ids repeat and an immutable file must never be overwritten.
 */
export async function uploadCustomChatImage({
	dataUrl,
	userId,
	kind,
}: {
	dataUrl: string;
	userId: number;
	kind: ChatCustomImageKind;
}) {
	const { buffer, extension } = dataUrlToImageBuffer(
		dataUrl,
		ALLOWED_CUSTOM_IMAGE_EXTENSIONS,
	);
	errorToastIfFalsy(
		buffer.length <= CUSTOM_IMAGE_LIMITS[kind].maxBytes,
		`${kind === "EMOTE" ? "Emote" : "Sticker"} image is too large`,
	);

	const fileName = `chat-${kind === "EMOTE" ? "emote" : "sticker"}-${userId}-${Date.now()}-${shortNanoid()}.${extension}`;
	await uploadImmutableToS3({
		key: fileName,
		body: buffer,
		contentType: `image/${extension}`,
	});

	return fileName;
}
