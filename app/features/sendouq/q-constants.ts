import { CHANNEL_PREFIX } from "~/features/events/events-types";

export const SENDOUQ = {
	SZ_MAP_COUNT: 6,
	OTHER_MODE_MAP_COUNT: 3,
	MAX_STAGE_REPEAT_COUNT: 2,
	OWN_PUBLIC_NOTE_MAX_LENGTH: 160,
	PRIVATE_USER_NOTE_MAX_LENGTH: 280,
	CANCEL_REASON_MAX_LENGTH: 500,
	/** How long the members of two matched up groups have to confirm they are ready to play */
	READY_CHECK_MINUTES: 6,
} as const;

/** Room for a friend code typed with the "SW-" prefix and dashes or spaces wherever the user likes */
export const FRIEND_CODE_MAX_LENGTH = 32;

export const FULL_GROUP_SIZE = 4;

export const SENDOUQ_BEST_OF = 7;

/** How long a finished match keeps offering its action tab, counted from when it was made. */
export const ACTION_TAB_AFTER_MATCH_MADE_SECONDS = 24 * 60 * 60; // 24 hours

/** Event bus channel that every user on the looking page subscribes to. */
export const SENDOUQ_LOOKING_CHANNEL = "sq-looking";

/** Event bus channel for revalidation messages targeted at a single group (e.g. a received like) */
export const sqGroupChannel = (groupId: number) =>
	`${CHANNEL_PREFIX.sqGroup}${groupId}`;

export const USER_SKILLS_CACHE_KEY = "user-skills";
