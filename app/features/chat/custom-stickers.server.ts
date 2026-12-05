import { badRequestIfFalsy } from "~/utils/remix.server";
import * as ChatCustomImageRepository from "./ChatCustomImageRepository.server";
import * as Stickers from "./core/Stickers";

/**
 * Bad request unless the message's custom sticker, when it has one, may be sent by the logged in
 * user: a supporter sending their own sticker that they haven't deleted.
 */
export async function requireSendableCustomSticker(contents: string) {
	const stickerId = Stickers.customStickerId(contents);
	if (stickerId === null) return;

	badRequestIfFalsy(
		await ChatCustomImageRepository.isSendableByActor({
			id: stickerId,
			kind: "STICKER",
		}),
	);
}
