/** Limits of map notes. */
export const MAP_NOTE = {
	/** Of one tab's text. */
	TEXT_MAX_LENGTH: 10_000,
	/** Of a tab's `PlanEncoding.encode` text, far above what a plan drawn by hand comes to. */
	PLAN_MAX_LENGTH: 200_000,
	/** Notes, each of up to `MAX_TABS` tabs. */
	MAX_PER_USER: 500,
	/** Notes of one map listed at once, the newest ones. */
	MAX_LISTED: 30,
} as const;
