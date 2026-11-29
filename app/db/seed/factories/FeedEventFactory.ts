import * as FeedEventRepository from "~/features/feed/FeedEventRepository.server";
import type {
	FeedEventDataByType,
	FeedEventType,
} from "~/features/feed/feed-types";
import { defineFactory } from "../core/defineFactory";

type InsertArgs = {
	[T in FeedEventType]: {
		userId: number;
		type: T;
		at: number;
		data: FeedEventDataByType[T];
	};
}[FeedEventType];

/** A feed event of the user, written like the indexer does: replacing all of the user's events, so one event per user. */
export const { create } = defineFactory({
	insert: ({ userId, ...event }: InsertArgs) =>
		FeedEventRepository.replaceAllByUserId({ userId, events: [event] }),
});
