import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import { numberedLogoFilename } from "../../../../scripts/seed-art-urls";
import { actAs } from "../core/actAs";
import { defineFactory } from "../core/defineFactory";

type Options = {
	/** Deleted by its owner: still in the table, but no longer theirs to send. */
	isDeleted?: boolean;
	/** Removed by a moderator (logged as its owner): old messages no longer show it. */
	isRemovedByModerator?: boolean;
};

/**
 * A supporter's custom chat sticker, or emote with `kind: "EMOTE"`. Default file is a numbered logo seeded
 * to local storage so it renders in dev.
 */
export const { create } = defineFactory({
	defaults: ({ seq }) => ({
		kind: "STICKER" as const,
		fileName: numberedLogoFilename(seq),
		name: `Sticker ${seq}`,
	}),
	insert: async (
		args: Parameters<typeof ChatCustomImageRepository.insert>[0],
	) => ({
		id: await ChatCustomImageRepository.insert(args),
		userId: args.userId,
		kind: args.kind,
	}),
	applyOptions: async (image, { isDeleted, isRemovedByModerator }: Options) => {
		if (isDeleted) {
			await actAs(image.userId, () =>
				ChatCustomImageRepository.deleteOwnById({
					id: image.id,
					kind: image.kind,
				}),
			);
		}

		if (isRemovedByModerator) {
			await actAs(image.userId, () =>
				ChatCustomImageRepository.removeByModerator(image.id),
			);
		}
	},
});
