"use server";

import { reload, respond } from "@solidjs/web";
import { requireSendableCustomImages } from "~/features/chat/custom-chat-image.server";
import { defineMutation } from "~/form/mutation.server";
import { requireRole } from "~/modules/permissions/guards.server";
import * as FeedItemIds from "../core/FeedItemIds";
import * as FeedCommentRepository from "../FeedCommentRepository.server";
import * as FeedFeedbackRepository from "../FeedFeedbackRepository.server";
import * as FeedReactionRepository from "../FeedReactionRepository.server";
import {
	commentOnFeedItemSchema,
	deleteFeedFeedbackSchema,
	sendFeedFeedbackSchema,
	setFeedReactionSchema,
} from "../feed-schemas";
import * as queries from "./feed-queries";

/** Comments on a post of the feed, from its page. */
export const commentOnFeedItem = defineMutation(
	commentOnFeedItemSchema,
	async ({ itemId, publicId, contents }) => {
		requireRole("FEED_TESTER");

		await requireSendableCustomImages(contents);
		await FeedCommentRepository.insert({ itemId, publicId, contents });

		return reload({
			revalidate: [queries.feedPage.key, queries.feedItem.key],
		});
	},
);

/** Reacts to a post of the feed, or takes the reaction back. */
export const setFeedReaction = defineMutation(
	setFeedReactionSchema,
	async ({ itemId, isReacted }) => {
		requireRole("FEED_TESTER");

		await FeedReactionRepository.setOwn({ itemId, isReacted });

		// the post shows on the feed and on its own page
		return reload({
			revalidate: [queries.feedPage.key, queries.feedItem.key],
		});
	},
);

/** Saves the viewer's feedback on a post, replacing what they said about it before. */
export const sendFeedFeedback = defineMutation(
	sendFeedFeedbackSchema,
	async ({ itemId, itemAt, kind, comment }) => {
		requireRole("FEED_TESTER");

		await FeedFeedbackRepository.upsertOwn({
			itemType: FeedItemIds.typeOf(itemId)!,
			itemAt,
			kind,
			comment,
		});

		return respond(null, { revalidate: [] });
	},
);

/** Takes back the viewer's feedback on the post's type. */
export const deleteFeedFeedback = defineMutation(
	deleteFeedFeedbackSchema,
	async ({ itemId, itemAt }) => {
		requireRole("FEED_TESTER");

		await FeedFeedbackRepository.deleteOwn({
			itemType: FeedItemIds.typeOf(itemId)!,
			itemAt,
		});

		return respond(null, { revalidate: [] });
	},
);
