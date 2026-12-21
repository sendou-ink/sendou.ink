import * as v from "valibot";
import { sendChatMessageSchema } from "~/features/chat/chat-schemas";
import { safeNullableStringSchema } from "~/utils/schema";
import * as FeedItemIds from "./core/FeedItemIds";
import {
	FEED_FEEDBACK_COMMENT_MAX_LENGTH,
	FEED_FEEDBACK_KINDS,
} from "./feed-constants";

const feedItemId = v.pipe(
	v.string(),
	v.maxLength(100),
	v.check((id) => FeedItemIds.typeOf(id) !== null),
);

const userId = v.pipe(v.number(), v.integer(), v.minValue(1));

/** The front page feed's search params, `feedPage`'s argument. */
export const feedQuerySchema = v.object({
	viewAs: v.nullable(userId),
	test: v.boolean(),
});

/** A post page's id and search params, `feedItem`'s argument. */
export const feedItemQuerySchema = v.object({
	id: feedItemId,
	viewAs: v.nullable(userId),
	sharedBy: v.nullable(userId),
	token: v.nullable(v.pipe(v.string(), v.maxLength(64))),
});

const itemAt = v.pipe(v.number(), v.integer());

export const commentOnFeedItemSchema = v.object({
	itemId: feedItemId,
	...sendChatMessageSchema.entries,
});

export const setFeedReactionSchema = v.object({
	itemId: feedItemId,
	isReacted: v.boolean(),
});

export const sendFeedFeedbackSchema = v.object({
	itemId: feedItemId,
	itemAt,
	kind: v.picklist(FEED_FEEDBACK_KINDS),
	comment: safeNullableStringSchema({ max: FEED_FEEDBACK_COMMENT_MAX_LENGTH }),
});

export const deleteFeedFeedbackSchema = v.object({
	itemId: feedItemId,
	itemAt,
});
