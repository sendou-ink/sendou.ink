import { afterAll, beforeAll, vi } from "vitest";
import * as Seasons from "~/features/mmr/core/Seasons";
import { earliest } from "~/utils/dates";

const { starts, ends } = Seasons.nthToDateRange(Seasons.allStarted()[0]);

// the database stamps its own rows with the real "now", so a pinned time in the
// future would make every one of them look long expired
const insideASeason = earliest(
	starts.add({ seconds: Math.floor(starts.until(ends).total("seconds") / 2) }),
	Temporal.Now.instant(),
);

/** Pins the suite's clock inside a season; seasons are a fixed list, so between the last ending and the next being added such tests would otherwise fail. */
export function pinClockInsideSeason() {
	beforeAll(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(insideASeason.epochMilliseconds);
	});

	afterAll(() => {
		vi.useRealTimers();
	});
}
