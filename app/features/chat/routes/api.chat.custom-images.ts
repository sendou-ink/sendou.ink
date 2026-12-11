import { requireUser } from "~/features/auth/core/user.server";
import { isSupporter } from "~/modules/permissions/utils";
import { skipPlainRevalidation } from "~/utils/remix";
import * as ChatCustomImageRepository from "../ChatCustomImageRepository.server";
import type { CustomChatImage } from "../chat-types";

export const shouldRevalidate = skipPlainRevalidation;

/** The custom stickers and emotes the user can send, for the pickers: none once they are no longer a supporter. Loaded when a chat box is first focused. */
export const loader = async (): Promise<{
	stickers: CustomChatImage[];
	emotes: CustomChatImage[];
}> => {
	const user = requireUser();
	if (!isSupporter(user)) return { stickers: [], emotes: [] };

	const stickers = await ChatCustomImageRepository.findAllByUserId({
		userId: user.id,
		kind: "STICKER",
	});
	const emotes = await ChatCustomImageRepository.findAllByUserId({
		userId: user.id,
		kind: "EMOTE",
	});

	return { stickers, emotes };
};
