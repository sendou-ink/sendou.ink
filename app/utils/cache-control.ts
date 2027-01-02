/** `Cache-Control` of an answer that is the same for everyone: the browser and a CDN keep it for `maxAge`. */
export function publicCacheControl({
	hours = 0,
	minutes = 0,
	seconds = 0,
}: {
	hours?: number;
	minutes?: number;
	seconds?: number;
}) {
	return `public, max-age=${hours * 3600 + minutes * 60 + seconds}`;
}
