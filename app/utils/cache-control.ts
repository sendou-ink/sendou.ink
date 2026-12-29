import { type Duration, milliseconds } from "date-fns";

/** `Cache-Control` of an answer that is the same for everyone: the browser and a CDN keep it for `maxAge`. */
export function publicCacheControl(maxAge: Duration) {
	return `public, max-age=${milliseconds(maxAge) / 1000}`;
}
