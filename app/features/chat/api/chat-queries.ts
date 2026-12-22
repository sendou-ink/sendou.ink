import { query } from "@solidjs/router";
import * as v from "valibot";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import { isSupporter } from "~/modules/permissions/utils";
import * as ChatCustomImageRepository from "../ChatCustomImageRepository.server";
import type { CustomChatImage, LinkEmbedData } from "../chat-types";
import * as LinkEmbeds from "../core/LinkEmbeds";
import { resolveLinkEmbed } from "../link-embeds.server";

const LINK_EMBED_PATH_MAX_LENGTH = 500;

const linkEmbedPathSchema = v.pipe(
	v.string(),
	v.maxLength(LINK_EMBED_PATH_MAX_LENGTH),
);

/** The custom stickers and emotes the viewer can send, for the pickers: none once they are no longer a supporter. Loaded when a chat box is first focused. */
export const ownCustomChatImages = query(
	async (): Promise<{
		stickers: CustomChatImage[];
		emotes: CustomChatImage[];
	}> => {
		"use server";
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
	},
	"ownCustomChatImages",
);

/**
 * The card a chat message shows for a link to this site, `path` being the link's canonical path (`LinkEmbeds.canonicalPath`,
 * e.g. `/to/1/matches/2`). Loaded when the message renders. `null` when the page gets no card or there is nothing to show.
 */
export const linkEmbed = query(
	async (path: string): Promise<LinkEmbedData | null> => {
		"use server";
		const target = LinkEmbeds.targetOf(v.parse(linkEmbedPathSchema, path));
		if (!target || !LinkEmbeds.isRemote(target)) return null;

		return resolveLinkEmbed({ target, user: getUser() });
	},
	"linkEmbed",
);
