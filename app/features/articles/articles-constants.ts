export const ARTICLES_FOLDER_PATH = "content/articles";

/** Articles change only with a deploy: a client may keep what it read of them for four hours. */
export const ARTICLES_CACHE_CONTROL = "public, max-age=14400";

/** How an article's date shows: a calendar day parsed as UTC midnight, formatting it in the viewer's zone would shift the day west of UTC. */
export const ARTICLE_DATE_FORMAT: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "numeric",
	year: "numeric",
	timeZone: "UTC",
};
