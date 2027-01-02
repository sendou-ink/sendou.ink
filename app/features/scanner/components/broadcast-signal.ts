/**
 * Sends one of the capture's game signals to the broadcast following it, retried for a while so a deploy restarting
 * the server or a network blip doesn't lose the cut it is for. A signal is safe to send twice: the broadcast changes
 * nothing for a game start it already put on air, nor for an end it already cut away from. Each attempt says how long
 * ago the signal was seen, the broadcast not cutting on an end seen too long ago (`BROADCAST_GAME_END_MAX_AGE_MS`).
 */
import type {
	BroadcastGameEvent,
	BroadcastGameSignal,
} from "~/features/broadcast/broadcast-types";

/** How long a signal is retried for, at most. */
const RETRY_FOR_MS = 10_000;
const RETRY_DELAY_MS = 1_000;
/** An attempt with no answer this long is given up on, so a hung request can't hold the signals after it back. */
const REQUEST_TIMEOUT_MS = 5_000;

/**
 * Posts the signal to `url`, retrying a failed attempt (no answer or a server error) until it goes through or
 * {@link RETRY_FOR_MS} is up. `isTargetKept` stops the retries once the capture follows another broadcast. Resolves
 * with why it didn't go through, `null` when it did.
 */
export async function postGameSignal({
	url,
	event,
	gameId,
	seenAt,
	isTargetKept,
}: {
	url: string;
	event: BroadcastGameEvent;
	gameId: number | null;
	/** When the scanner saw it, epoch ms. */
	seenAt: number;
	isTargetKept: () => boolean;
}): Promise<string | null> {
	const giveUpAt = Temporal.Now.instant().epochMilliseconds + RETRY_FOR_MS;

	while (true) {
		const signal: BroadcastGameSignal = {
			...event,
			gameId,
			ageMs: Math.max(
				0,
				Math.round(Temporal.Now.instant().epochMilliseconds - seenAt),
			),
		};
		let error: string;
		let isRetried = true;
		try {
			const response = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(signal),
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
			if (response.ok) return null;

			error = `HTTP ${response.status}`;
			isRetried = response.status >= 500;
		} catch (caught) {
			error = caught instanceof Error ? caught.message : String(caught);
		}

		if (
			!isRetried ||
			!isTargetKept() ||
			Temporal.Now.instant().epochMilliseconds + RETRY_DELAY_MS >= giveUpAt
		) {
			return error;
		}
		await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
	}
}
