/** hh:mm:ss for positions in a session or file, CSV cells and scan progress. */
export function formatTime(t: number): string {
	const total = Math.max(0, Math.floor(t));
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
