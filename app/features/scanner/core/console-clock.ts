/**
 * The console clock offset vote shared by the scanner (its history screens
 * against the games it saw live) and scanner-ingest (its battle log reads
 * against the sender's reported games). A battle log screen shows its game's
 * recording time on the console's clock, which can run hours off the real time
 * (another timezone than the browser, a misread AM/PM). Each pairing of a read
 * with a game it could show gives one offset; the callers build the pairings.
 */

/** A battle log read paired with a game it could show, and the offset that pairing implies. */
export interface ClockPairing {
	/** index of the read */
	read: number;
	/** index of the game */
	game: number;
	/** ms to add to the read's time to get the game's */
	offset: number;
}

/**
 * The offset that the most distinct reads and distinct games, paired one to
 * one, agree on within `agreementMs`; on a tie the one nearer 0. 0 when fewer
 * than `minSupport` games agree: a lone pairing could be another play of the
 * same map.
 */
export function agreedOffset(
	pairs: readonly ClockPairing[],
	{ agreementMs, minSupport }: { agreementMs: number; minSupport: number },
): number {
	let best = { offset: 0, support: 0 };
	for (const candidate of pairs) {
		const support = oneToOnePairings(
			pairs.filter(
				(pair) => Math.abs(pair.offset - candidate.offset) <= agreementMs,
			),
		);
		if (
			support > best.support ||
			(support === best.support &&
				Math.abs(candidate.offset) < Math.abs(best.offset))
		) {
			best = { offset: candidate.offset, support };
		}
	}

	return best.support >= minSupport ? best.offset : 0;
}

/** How many of the pairs hold no read and no game twice (greedy, in order). */
function oneToOnePairings(pairs: readonly ClockPairing[]): number {
	const reads = new Set<number>();
	const games = new Set<number>();
	for (const pair of pairs) {
		if (reads.has(pair.read) || games.has(pair.game)) continue;
		reads.add(pair.read);
		games.add(pair.game);
	}
	return games.size;
}
