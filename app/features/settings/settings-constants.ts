export const SETTINGS_TAB_SLUGS = [
	"profile",
	"widgets",
	"user-card",
	"match-profile",
	"preferences",
	"locale",
	"theme",
	"sounds",
	"chat",
] as const;

export type SettingsTabSlug = (typeof SETTINGS_TAB_SLUGS)[number];

export const MATCH_PROFILE_WEAPON_POOL_ID = "weapon-pool";

/** Far more than there are pages and anyone has teams and organizations. */
export const QUICK_ACCESS_MAX_COUNT = 100;
