export const SEARCH_TYPES = [
	"users",
	"teams",
	"organizations",
	"tournaments",
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

/** Every search type plus `"all"`, which searches each type with the limit applying per type. */
export const SEARCH_PARAM_TYPES = [...SEARCH_TYPES, "all"] as const;
