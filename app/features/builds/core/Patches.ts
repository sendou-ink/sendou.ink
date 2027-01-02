/**
 * Splatoon 3 game versions (patches), `PATCHES` of `builds-constants.ts` listing the ones that changed weapon
 * parameters with their release dates. A build card shows the patch it was last updated in, as abilities that
 * worked then may not after a balance change.
 */
import { PATCHES } from "../builds-constants";

/** Game patch (e.g. "11.2.0") that was current at the given time, null if older than every known patch. */
export function currentAt(time: Temporal.Instant) {
	// in UTC, so that the server and every browser name the same patch
	const isoDate = time.toZonedDateTimeISO("UTC").toPlainDate().toString();

	return PATCHES.find(({ date }) => date <= isoDate)?.patch ?? null;
}
