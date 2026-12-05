import { requireUser } from "~/features/auth/core/user.server";
import { isSupporter } from "~/modules/permissions/utils";
import * as ChatCustomImageRepository from "../ChatCustomImageRepository.server";
import type { CustomChatSticker } from "../chat-types";

/** The custom stickers the user can send, for the sticker picker: none once they are no longer a supporter. Loaded when the picker first opens. */
export const loader = async (): Promise<{ stickers: CustomChatSticker[] }> => {
	const user = requireUser();

	return {
		stickers: isSupporter(user)
			? await ChatCustomImageRepository.findAllByUserId({
					userId: user.id,
					kind: "STICKER",
				})
			: [],
	};
};
