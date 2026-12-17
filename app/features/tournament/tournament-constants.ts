import { TEAM } from "../team/team-constants";

export const TOURNAMENT = {
	TEAM_NAME_MAX_LENGTH: TEAM.NAME_MAX_LENGTH,
	AVAILABLE_BEST_OF: [1, 3, 5, 7, 9] as const,
	ENOUGH_TEAMS_TO_START: 2,
	MAX_BRACKETS_PER_TOURNAMENT: 10,
	BRACKET_NAME_MAX_LENGTH: 32,
	MAX_MEMBERS_PER_TEAM_UPPER_LIMIT: 10,
	PLACEMENT_MAX: 100,
	// fallback, normally set by the user explicitly
	RR_DEFAULT_TEAM_COUNT_PER_GROUP: 4,
	RR_TEAMS_PER_GROUP_OPTIONS: [3, 4, 5, 6, 7, 8],
	RR_AB_DIVISIONS_TEAMS_PER_GROUP_OPTIONS: [4, 6, 8, 10, 12],
	SWISS_DEFAULT_GROUP_COUNT: 1,
	SWISS_DEFAULT_ROUND_COUNT: 5,
	SE_DEFAULT_HAS_THIRD_PLACE_MATCH: true,
	ELIMINATION_GROUP_COUNT_OPTIONS: [
		1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
	],
	MAX_SAVED_COUNT: 20,
	/** Most teams, real ones included, a test tournament can be filled up to with fake teams. */
	FAKE_TEAMS_MAX_TOTAL_TEAMS: 256,
	/** Size of the fixed fake player pool (`User.isFakePlayer`), enough for the max teams of four. */
	FAKE_PLAYER_POOL_SIZE: 1024,
	/** How many fake teams the add form suggests, at most. */
	FAKE_TEAMS_DEFAULT_COUNT: 8,
	/** How many days after a tournament ends VOD links are shown on the bracket */
	VOD_VISIBILITY_DAYS: 7,
	/** How long before the start regular check-in opens, closing when the tournament starts */
	REGULAR_CHECK_IN_WINDOW_MS: 60 * 60 * 1000,
	/** How long before a follow-up bracket's own start time its check-in opens, closing when it starts */
	BRACKET_CHECK_IN_WINDOW_MS: 60 * 60 * 1000,
	/** Most time between the latest bracket starting and a follow-up bracket's own start time for it to still be the same day */
	SAME_DAY_FOLLOW_UP_BRACKET_MAX_GAP_MS: 12 * 60 * 60 * 1000,
	ROUND_NAMES: {
		WB_FINALS: "WB Finals",
		GRAND_FINALS: "Grand Finals",
		BRACKET_RESET: "Bracket Reset",
		FINALS: "Finals",
		LB_FINALS: "LB Finals",
		LB_SEMIS: "LB Semis",
		THIRD_PLACE_MATCH: "3rd place match",
		FINALS_THIRD_PLACE_MATCH_UNIFIED: "Finals + 3rd place match",
	},
} as const;

export const TOURNAMENT_STAGE_TYPES = [
	"single_elimination",
	"double_elimination",
	"round_robin",
	"swiss",
] as const;

/** Parts of an elimination group that number their rounds separately: the (winners) bracket, the losers bracket and the finals (grand finals or a consolation final). */
export const TOURNAMENT_ROUND_SECTIONS = [
	"winners",
	"losers",
	"finals",
] as const;

export type TournamentRoundSection = (typeof TOURNAMENT_ROUND_SECTIONS)[number];

/** AUTO = teams pick map pools ahead and each round's map list is made automatically, TO = the TO picks the maps. */
export type TournamentMapPickingStyle = "TO" | "AUTO";

/** Where team picked maps come from: SendouQ legal maps, every map or a pool the organizer builds. */
export const TEAM_PICK_POOLS = ["SENDOUQ", "ALL", "CUSTOM"] as const;

export type TeamPickPool = (typeof TEAM_PICK_POOLS)[number];

export const TOURNAMENT_STAFF_ROLES = [
	"ORGANIZER",
	"STREAMER",
	"POOL_CAPTAIN",
] as const;

export type TournamentStaffRole = (typeof TOURNAMENT_STAFF_ROLES)[number];

export const TOURNAMENT_AUDIT_LOG_TYPES = [
	"MEMBER_ADDED",
	"MEMBER_REMOVED",
	"TEAM_REGISTERED",
	"TEAM_UNREGISTERED",
	"TEAM_CHECKED_IN",
	"TEAM_CHECKED_OUT",
	"TEAM_DROPPED_OUT",
	"TEAM_DROP_OUT_UNDONE",
	"UPDATE_IN_GAME_NAME",
	"UPDATE_TOURNAMENT_NAME",
	"MATCH_STATION_CHANGED",
] as const;

export type TournamentAuditLogType =
	(typeof TOURNAMENT_AUDIT_LOG_TYPES)[number];
