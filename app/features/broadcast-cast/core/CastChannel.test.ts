import { describe, expect, test } from "vitest";
import type { CastAccount } from "~/db/tables-json";
import type { StreamQueueEntryWithStatus } from "~/features/tournament-stream-queue/core/StreamQueue";
import * as CastChannel from "./CastChannel";

const twitch: CastAccount = {
	platform: "TWITCH",
	account: "SendouInk",
	name: "SendouInk",
};
const youtube: CastAccount = {
	platform: "YOUTUBE",
	account: "UC1234567890",
	name: "Splat Cast!",
};
const youtubeWithoutLatinName: CastAccount = {
	platform: "YOUTUBE",
	account: "UCabcdef",
	name: "スプラ",
};

describe("CastChannel.findBySlug", () => {
	test.each([
		{ why: "twitch login lowercased", slug: "sendouink", expected: twitch },
		{ why: "youtube name slugified", slug: "splat-cast", expected: youtube },
		{
			why: "youtube channel id when the name has no slug",
			slug: "ucabcdef",
			expected: youtubeWithoutLatinName,
		},
		{ why: "unknown", slug: "nope", expected: undefined },
	])("$why", ({ slug, expected }) => {
		const channel = CastChannel.findBySlug(
			[twitch, youtube, youtubeWithoutLatinName],
			slug,
		);

		expect(channel?.account).toBe(expected?.account);
	});

	const twitchOfSameBrand: CastAccount = {
		platform: "TWITCH",
		account: "squidboards",
		name: "squidboards",
	};
	const youtubeOfSameBrand: CastAccount = {
		platform: "YOUTUBE",
		account: "UCxxxxxxxxxxxxxxxxxxxxxx",
		name: "Squidboards",
	};
	const youtubeWithSameTitle: CastAccount = {
		platform: "YOUTUBE",
		account: "UCyyyyyyyyyyyyyyyyyyyyyy",
		name: "Squidboards",
	};

	test.each([
		{
			why: "a Twitch login and a YouTube channel named the same",
			castAccounts: [twitchOfSameBrand, youtubeOfSameBrand],
		},
		{
			why: "a YouTube channel listed before a Twitch login of the same name",
			castAccounts: [youtubeOfSameBrand, twitchOfSameBrand],
		},
		{
			why: "two YouTube channels with the same title",
			castAccounts: [youtubeOfSameBrand, youtubeWithSameTitle],
		},
	])("reaches every channel by its own slug: $why", ({ castAccounts }) => {
		const reached = CastChannel.list(castAccounts).map(
			(channel) => CastChannel.findBySlug(castAccounts, channel.slug)?.account,
		);

		expect(reached).toEqual(castAccounts.map((account) => account.account));
	});

	test("keeps the Twitch login as the slug when a YouTube channel has the same name", () => {
		const channel = CastChannel.findBySlug(
			[youtubeOfSameBrand, twitchOfSameBrand],
			"squidboards",
		);

		expect(channel?.platform).toBe("TWITCH");
	});
});

describe("CastChannel.featuredMatchId", () => {
	const channel = { platform: "TWITCH" as const, account: "sendouink" };
	const otherChannel = { platform: "TWITCH" as const, account: "other" };

	test.each([
		{
			why: "the match on stream on the channel over a queued one",
			streamQueue: [
				entry({ ...otherChannel, matchId: 1, isOnStream: true }),
				entry({ ...channel, matchId: 3 }),
				entry({ ...channel, matchId: 2, isOnStream: true }),
			],
			expected: 2,
		},
		{
			why: "the first queued match when nothing is on stream",
			streamQueue: [
				entry({ ...otherChannel, matchId: 1, isOnStream: true }),
				entry({ ...channel, matchId: 3 }),
				entry({ ...channel, matchId: 4 }),
			],
			expected: 3,
		},
		{
			why: "the first queued match skipping flagged ones",
			streamQueue: [
				entry({ ...channel, matchId: 3, status: "FLAGGED" }),
				entry({ ...channel, matchId: null }),
				entry({ ...channel, matchId: 4 }),
			],
			expected: 4,
		},
		{
			why: "a twitch login differing only in case",
			streamQueue: [
				entry({ platform: "TWITCH", account: "SendouInk", matchId: 5 }),
			],
			expected: 5,
		},
		{
			why: "none for the same account name on another platform",
			streamQueue: [
				entry({ platform: "YOUTUBE", account: "sendouink", matchId: 6 }),
			],
			expected: null,
		},
		{
			why: "none for the channel",
			streamQueue: [entry({ ...otherChannel, matchId: 1, isOnStream: true })],
			expected: null,
		},
	])("$why", ({ streamQueue, expected }) => {
		expect(CastChannel.featuredMatchId({ streamQueue, channel })).toBe(
			expected,
		);
	});
});

function entry(
	args: Pick<StreamQueueEntryWithStatus, "platform" | "account" | "matchId"> &
		Partial<StreamQueueEntryWithStatus>,
): StreamQueueEntryWithStatus {
	return {
		id: args.matchId ?? 0,
		bracketIdx: null,
		roundNumber: null,
		teamOneId: null,
		teamTwoId: null,
		isHeld: false,
		isOnStream: false,
		status: "PLAYABLE",
		...args,
	};
}
