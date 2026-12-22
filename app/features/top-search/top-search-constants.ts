/** Rows per page of a month's Top 500 leaderboard. */
export const PLACEMENTS_PAGE_SIZE = 100;

/** Placements are added once a month: a client or the CDN may keep a page of them for an hour. */
export const TOP_SEARCH_CACHE_CONTROL = "public, max-age=3600";
