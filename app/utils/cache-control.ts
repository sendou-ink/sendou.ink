/** `Cache-Control` of an answer that is the same for everyone: the browser and a CDN keep it for `maxAge`. */
export function publicCacheControl(maxAge: Temporal.DurationLike) {
	return `public, max-age=${Temporal.Duration.from(maxAge).total("seconds")}`;
}
