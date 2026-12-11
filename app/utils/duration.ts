/** Seconds as m:ss, with an hours part only when needed ("1:02:10", "3:05"). Fractions floor, negatives clamp to 0. */
export function formatDuration(seconds: number) {
	const total = wholeSeconds(seconds);
	const hours = Math.floor(total / 3600);
	if (hours === 0) return formatMinutesSeconds(total);

	return `${hours}:${twoDigits(Math.floor((total % 3600) / 60))}:${twoDigits(total % 60)}`;
}

/** Seconds as M:SS, minutes never rolling over into hours (215 → "3:35", 3725 → "62:05"). Fractions floor, negatives clamp to 0. */
export function formatMinutesSeconds(seconds: number) {
	const total = wholeSeconds(seconds);

	return `${Math.floor(total / 60)}:${twoDigits(total % 60)}`;
}

function wholeSeconds(seconds: number) {
	return Math.max(0, Math.floor(seconds));
}

function twoDigits(value: number) {
	return String(value).padStart(2, "0");
}
