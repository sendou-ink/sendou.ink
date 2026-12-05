import * as ChatStickerRepository from "~/features/chat/ChatStickerRepository.server";
import { numberedLogoFilename } from "../../../../scripts/seed-art-urls";
import { actAs } from "../core/actAs";
import { defineFactory } from "../core/defineFactory";

type Options = {
	/** Deleted by its owner: still in the table, but no longer theirs to send. */
	isDeleted?: boolean;
	/** Removed by a moderator (logged as its owner): old messages no longer show it. */
	isRemovedByModerator?: boolean;
};

/** A supporter's custom chat sticker. Default file is a numbered logo seeded to local storage so it renders in dev. */
export const { create } = defineFactory({
	defaults: ({ seq }) => ({
		fileName: numberedLogoFilename(seq),
		name: `Sticker ${seq}`,
	}),
	insert: async (args: Parameters<typeof ChatStickerRepository.insert>[0]) => ({
		id: await ChatStickerRepository.insert(args),
		userId: args.userId,
	}),
	applyOptions: async (
		sticker,
		{ isDeleted, isRemovedByModerator }: Options,
	) => {
		if (isDeleted) {
			await actAs(sticker.userId, () =>
				ChatStickerRepository.deleteOwnById(sticker.id),
			);
		}

		if (isRemovedByModerator) {
			await actAs(sticker.userId, () =>
				ChatStickerRepository.removeByModerator(sticker.id),
			);
		}
	},
});
