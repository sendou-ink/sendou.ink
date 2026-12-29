import { publicCacheControl } from "~/utils/cache-control";

export const TROPHY_NAME_MIN_LENGTH = 1;
export const TROPHY_NAME_MAX_LENGTH = 32;

export const TROPHY_MODEL_MAX_LENGTH = 1024 * 1024;
export const TROPHY_MODEL_RECOMMENDED_MAX_DRAW_CALLS = 15;
export const TROPHY_MODEL_RECOMMENDED_MAX_POLYS = 5000;
export const TROPHY_MODEL_RECOMMENDED_MAX_EFFECTS = 5;

/** A model only changes when an edit of the trophy is approved: a client or the CDN may keep it for an hour. */
export const TROPHY_MODEL_CACHE_CONTROL = publicCacheControl({ hours: 1 });

export const TROPHY_APPROVALS_REQUIRED = 3;

export const TROPHY_DESCRIPTION_MAX_LENGTH = 3000;

export const TROPHY_DECLINE_REASON_MIN_LENGTH = 1;
export const TROPHY_DECLINE_REASON_MAX_LENGTH = 3000;

export const TROPHY_PENDING_PER_USER_LIMIT = 5;

export const SMALL_TROPHIES_PER_DISPLAY_PAGE = 6;

export const TROPHY_UPCOMING_HIGHLIGHT_WEEKS = 4;
