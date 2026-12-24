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

const readOwnCustomChatImages = async (): Promise<{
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
};

/** The custom stickers and emotes the viewer can send, for the pickers: none once they are no longer a supporter. Loaded when a chat box is first focused. */
export const ownCustomChatImages = query(
	readOwnCustomChatImages,
	"ownCustomChatImages",
);

const readLinkEmbed = async (path: string): Promise<LinkEmbedData | null> => {
	"use server";
	const target = LinkEmbeds.targetOf(v.parse(linkEmbedPathSchema, path));
	if (!target || !LinkEmbeds.isRemote(target)) return null;

	return resolveLinkEmbed({ target, user: getUser() });
};

/**
 * The card a chat message shows for a link to this site, `path` being the link's canonical path (`LinkEmbeds.canonicalPath`,
 * e.g. `/to/1/matches/2`). Loaded when the message renders. `null` when the page gets no card or there is nothing to show.
 */
export const linkEmbed = query(readLinkEmbed, "linkEmbed");

/** The server functions of these queries, which the ban check lets a banned user call for the helpdesk's chats. */
export const CHAT_QUERY_FUNCTIONS = [readOwnCustomChatImages, readLinkEmbed];
