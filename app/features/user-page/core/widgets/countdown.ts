/** Time left from `now` until `target` split into whole days, hours, minutes and seconds. `null` once the target has passed. */
export function remainingUntil(
	now: Temporal.Instant,
	target: Temporal.Instant,
): Temporal.Duration | null {
	const timeLeft = now.until(target).round({
		largestUnit: "day",
		smallestUnit: "second",
		roundingMode: "trunc",
	});

	return timeLeft.sign > 0 ? timeLeft : null;
}
