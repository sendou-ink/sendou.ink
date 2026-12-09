import type {
	LoaderFunctionArgs,
	ShouldRevalidateFunction,
} from "react-router";
import { getUser } from "~/features/auth/core/user.server";
import type { LinkEmbedData } from "../chat-types";
import * as LinkEmbeds from "../core/LinkEmbeds";
import { resolveLinkEmbed } from "../link-embeds.server";

/** Never revalidated: nothing the page does changes the linked page, and `LinkEmbedCards` refetches a stale card when it mounts again. */
export const shouldRevalidate: ShouldRevalidateFunction = () => false;

/**
 * The card a chat message shows for a link to this site, the path after `/link-embed` being the
 * link's (e.g. `/link-embed/to/1/matches/2`). Loaded when the message renders. `null` when the
 * page gets no card or there is nothing to show, so the fetcher never throws to the page.
 */
export const loader = async ({
	params,
	request,
}: LoaderFunctionArgs): Promise<{ embed: LinkEmbedData | null }> => {
	const { search } = new URL(request.url);
	const target = LinkEmbeds.targetOf(`/${params["*"] ?? ""}${search}`);
	if (!target || !LinkEmbeds.isRemote(target)) return { embed: null };

	return { embed: await resolveLinkEmbed({ target, user: getUser() }) };
};
