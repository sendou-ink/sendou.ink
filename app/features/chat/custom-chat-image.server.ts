import type { ChatCustomImageKind } from "~/db/tables";
import { dataUrlToImageBuffer } from "~/features/img-upload/image-bytes.server";
import { uploadImmutableToS3 } from "~/features/img-upload/s3.server";
import { badRequestIfFalsy } from "~/utils/http-errors.server";
import { shortNanoid } from "~/utils/id";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import * as ChatCustomImageRepository from "./ChatCustomImageRepository.server";
import { CUSTOM_IMAGE_LIMITS } from "./chat-constants";
import * as Emotes from "./core/Emotes";
import * as Stickers from "./core/Stickers";
import { CUSTOM_IMAGE_EXTENSIONS } from "./custom-chat-image";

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
		CUSTOM_IMAGE_EXTENSIONS,
	);
	errorToastIfFalsy(
		buffer.length <= CUSTOM_IMAGE_LIMITS[kind].maxBytes,
		`${kind === "EMOTE" ? "Emote" : "Sticker"} image is too large`,
	);

	const fileName = `chat-${kind === "EMOTE" ? "emote" : "sticker"}-${userId}-${Temporal.Now.instant().epochMilliseconds}-${shortNanoid()}.${extension}`;
	await uploadImmutableToS3({
		key: fileName,
		body: buffer,
		contentType: `image/${extension}`,
	});

	return fileName;
}

/**
 * Bad request unless every custom sticker and emote of the message may be sent by the logged in user: a
 * supporter sending their own that they haven't deleted.
 */
export async function requireSendableCustomImages(contents: string) {
	const stickerId = Stickers.customStickerId(contents);
	if (stickerId !== null) {
		badRequestIfFalsy(
			await ChatCustomImageRepository.areSendableByActor({
				ids: [stickerId],
				kind: "STICKER",
			}),
		);
	}

	badRequestIfFalsy(
		await ChatCustomImageRepository.areSendableByActor({
			ids: Emotes.customEmoteIds(contents),
			kind: "EMOTE",
		}),
	);
}
