import type { CastAccount } from "~/db/tables-json";
import type { BroadcastChannel } from "~/features/broadcast/broadcast-types";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import { mySlugify } from "~/utils/urls";

/** The tournament's broadcast channels, one per cast account, each with a slug no other channel of the tournament has. */
export function list(castAccounts: CastAccount[] | null): BroadcastChannel[] {
	const accounts = castAccounts ?? [];
	const takenSlugs = new Set(
		accounts
			.filter((castAccount) => castAccount.platform === "TWITCH")
			.map(twitchSlug),
	);

	return accounts.map((castAccount) => ({
		platform: castAccount.platform,
		account: castAccount.account,
		name: castAccount.name,
		slug:
			castAccount.platform === "TWITCH"
				? twitchSlug(castAccount)
				: claimYouTubeSlug(castAccount, takenSlugs),
	}));
}

/** The broadcast channel the URL key points to, `undefined` when the tournament has no such cast account. */
export function findBySlug(
	castAccounts: CastAccount[] | null,
	channelSlug: string,
): BroadcastChannel | undefined {
	return list(castAccounts).find((channel) => channel.slug === channelSlug);
}

/**
 * Id of the match the channel features: the one on stream on it, or else the next one in its stream queue so that
 * pre-show scenes have teams before the first Next match.
 */
export function featuredMatchId({
	streamQueue,
	channel,
}: {
	streamQueue: StreamQueue.StreamQueueEntryWithStatus[];
	channel: Pick<BroadcastChannel, "platform" | "account">;
}): number | null {
	const entries = StreamQueue.ofChannel(streamQueue, channel);

	return (
		entries.find((entry) => entry.isOnStream)?.matchId ??
		StreamQueue.nextEntry(entries)?.matchId ??
		null
	);
}

/** Twitch logins are readable URL keys as is and unique among the cast accounts. */
function twitchSlug(castAccount: CastAccount) {
	return castAccount.account.toLowerCase();
}

/** YouTube's account is an opaque channel id so its name is used instead, unless another channel already has that slug. */
function claimYouTubeSlug(castAccount: CastAccount, takenSlugs: Set<string>) {
	const nameSlug = mySlugify(castAccount.name);
	const slug =
		nameSlug && !takenSlugs.has(nameSlug)
			? nameSlug
			: castAccount.account.toLowerCase();

	takenSlugs.add(slug);
	return slug;
}
