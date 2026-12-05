export const SETTINGS_TAB_SLUGS = [
	"preferences",
	"match-profile",
	"locale",
	"theme",
	"sounds",
	"chat",
] as const;

export type SettingsTabSlug = (typeof SETTINGS_TAB_SLUGS)[number];

export const MATCH_PROFILE_WEAPON_POOL_ID = "weapon-pool";
