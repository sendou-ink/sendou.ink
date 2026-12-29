import { publicCacheControl } from "~/utils/cache-control";

/** The answer of a front page query that is the same for everyone, kept by the browser and a CDN for 10 minutes. */
export const FRONT_PAGE_CACHE_CONTROL = publicCacheControl({ minutes: 10 });
