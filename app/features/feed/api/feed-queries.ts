import { query } from "@solidjs/router";
import * as v from "valibot";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { badRequest, notFoundIfNullish } from "~/utils/remix.server";
import * as FeedComments from "../core/FeedComments.server";
import * as FeedItems from "../core/FeedItems.server";
import * as FeedPage from "../core/FeedPage.server";
import * as FeedShare from "../core/FeedShare.server";
import * as FeedReactionRepository from "../FeedReactionRepository.server";
import * as FeedRepository from "../FeedRepository.server";
import { feedItemQuerySchema, feedQuerySchema } from "../feed-schemas";

const MAX_MOCK_COMMENTERS = 8;

/**
 * The viewer's feed, `null` for anyone but a feed tester who picked the new home page (the front page shows
 * its regular content instead). `viewAs` and `test` are the front page's search params.
 */
export const feedPage = query(
	async (args: v.InferOutput<typeof feedQuerySchema>) => {
		"use server";
		if (!v.is(feedQuerySchema, args)) badRequest();

		const { viewAs, test } = args;
		const user = getUser();

		if (
			!user?.roles.includes("FEED_TESTER") ||
			!user.preferences?.newHomePage
		) {
			return null;
		}

		return FeedPage.load({
			viewerId: viewAs ?? user.id,
			userId: user.id,
			mode: test ? "TEST" : "REAL",
			isScoreShown: user.roles.includes("ADMIN") || user.roles.includes("DEV"),
		});
	},
	"feedPage",
);

/**
 * A post of the feed with its comments, for `/feed/:id`. Seen as the viewer sees it, or as the sharer did when
 * opened from a valid share link (`sharedBy` and `token`).
 */
export const feedItem = query(
	async (args: v.InferOutput<typeof feedItemQuerySchema>) => {
		"use server";
		if (!v.is(feedItemQuerySchema, args)) badRequest();

		requireRole("FEED_TESTER");
		const user = requireUser();

		const { id, viewAs, sharedBy, token } = args;

		const isShared =
			sharedBy !== null &&
			token !== null &&
			FeedShare.isValid({ itemId: id, sharerId: sharedBy, token });
		const viewerId = isShared ? sharedBy : (viewAs ?? user.id);

		const { item, ctx } = notFoundIfNullish(
			await FeedItems.findById({ id, viewerId }),
		);
		const friends =
			ctx.mode === "TEST"
				? await FeedRepository.findCommentAuthorsByIds(
						ctx.friendIds.slice(0, MAX_MOCK_COMMENTERS),
					)
				: [];
		const reactions = await FeedReactionRepository.findByItemIds({
			itemIds: [item.id],
			userId: user.id,
		});

		return {
			mode: ctx.mode,
			now: ctx.now,
			item,
			comments: await FeedComments.forItem({
				item,
				mode: ctx.mode,
				friends,
				now: ctx.now,
			}),
			reactionCount: reactions.countByItemId[item.id] ?? 0,
			isReacted: reactions.reactedItemIds.includes(item.id),
			shareToken: FeedShare.token({ itemId: item.id, sharerId: viewerId }),
			sharedBy: isShared ? sharedBy : null,
			viewAs: !isShared && viewerId !== user.id ? viewerId : null,
		};
	},
	"feedItem",
);
