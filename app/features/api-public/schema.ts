import type { Pronouns } from "~/db/tables-json";
import type { TierName } from "~/features/mmr/mmr-constants";
import type { BracketData } from "~/features/tournament-bracket/core/engine/types";

/** GET /api/user/{userId|discordId|customUrl} */

export interface GetUserResponse {
	id: number;
	/** @example "Sendou" */
	name: string;
	/** @example "79237403620945920" */
	discordId: string;
	/** @example "https://sendou.ink/u/sendou" */
	url: string;
	/** @example "https://sendou.nyc3.cdn.digitaloceanspaces.com/avatar-274-6fc41a44b069a0d2152ac06d1e496c6c.webp" */
	avatarUrl: string | null;
	/** @example "FI" */
	country: string | null;
	socials: {
		twitch: string | null;
		/** YouTube channel ID @example "UCLN8s9Ogn71QcCYIPtb9mtw" */
		youtube: string | null;
		/** @deprecated */
		twitter: null;
		bsky: string | null;
	};
	plusServerTier: 1 | 2 | 3 | null;
	weaponPool: Array<ProfileWeapon>;
	badges: Array<Badge>;
	/** Teams user is member of. The main team is always first in the array. */
	teams: Array<GlobalTeamMembership>;
	/** Splatoon 3 splashtag name & ID, if one is set. @example "Sendou#2955" */
	inGameName: string | null;
	/** User's pronouns. @example { "subject": "he", "object": "him" } */
	pronouns: Pronouns | null;
	peakXp: number | null;
	/** Users current (or previous if it's off-season) ranked season (SendouQ & ranked tournaments) rank. Null if no rank for the season in question or the season does not have yet enough players on the leaderboard. */
	currentRank: SeasonalRank | null;
}

/** GET /api/user/{userId|discordId|customUrl}/ids */

export interface GetUserIdsResponse {
	id: number;
	/** @example "79237403620945920" */
	discordId: string;
	/** @example "sendou" */
	customUrl: string | null;
}

/** GET /api/team/{teamId} */

export interface GetTeamResponse {
	id: number;
	/** Name of the global team. @example "Moonlight" */
	name: string;
	/** URL for the global team page. @example "https://sendou.ink/t/moonlight" */
	teamPageUrl: string;
	/** URL for the global team logo. @example "https://sendou.nyc3.cdn.digitaloceanspaces.com/pickup-logo-uReSb1b1XS3TWGLCKMDUD-1719054364813.webp" */
	logoUrl: string | null;
}

/** GET /api/calendar/{year}/{week} */

export type GetCalendarWeekResponse = Array<{
	/** @example "In The Zone 30" */
	name: string;
	tournamentId: number | null;
	/** @example "https://sendou.ink/to/9/brackets" */
	tournamentUrl: string | null;
	/** @example "2024-01-12T20:00:00.000Z" */
	startTime: string;
}>;

/** GET /api/user/{userId}/active-match */

export interface GetUsersActiveMatchResponse {
	/** The user's current match ID or null if none */
	matchId: number | null;
	/** What kind of match the user is in right now */
	lobby: "sendouq" | "tournament" | null;
	/** The ID of the tournament (null for sendouq or no match) */
	tournamentId: number | null;
	/** The bracket index within the tournament (null for sendouq or no match). Can be used with GET /api/tournament/{tournamentId}/brackets/{bracketIdx} */
	bracketIdx: number | null;
}

/** GET /api/sendouq/active-match/{userId} */

export interface GetUsersActiveSendouqMatchResponse {
	/** The user's current match ID or null if none */
	matchId: number | null;
}

/** GET /api/sendouq/match/{matchId} */

export interface GetSendouqMatchResponse {
	teamAlpha: SendouqMatchTeam | null;
	teamBravo: SendouqMatchTeam | null;
	mapList: Array<MapListMap>;
}

type SendouqMatchTeam = {
	id: number;
	score: number;
	players: Array<SendouqMatchPlayer>;
};

type SendouqMatchPlayer = {
	userId: number;
	/** User's rank at the start time of the match */
	rank: SendouQRank | null;
};

type SendouQRank = { name: TierName; isPlus: boolean };

/** GET /api/tournament/{tournamentId} */

export interface GetTournamentResponse {
	/** @example "In The Zone 30" */
	name: string;
	/** @example "https://sendou.ink/to/9/brackets" */
	url: string;
	/** @example "https://sendou-assets.nyc3.cdn.digitaloceanspaces.com/img/tournament-logos/itz.avif" */
	logoUrl: string | null;
	/** @example "2024-01-12T20:00:00.000Z" */
	startTime: string;
	teams: {
		registeredCount: number;
		checkedInCount: number;
	};
	brackets: TournamentBracket[];
	organizationId: number | null;
	/** Has the tournament concluded (no editing possible anymore, results added to user profiles unless it's a test tournament) */
	isFinalized: boolean;
}

/** GET /api/tournament/{tournamentId}/teams */

export type GetTournamentTeamsResponse = Array<{
	id: number;
	/** @example "Team Olive" */
	name: string;
	/** @example "2024-01-12T20:00:00.000Z" */
	registeredAt: string;
	checkedIn: boolean;
	/** URL for the tournament team page. @example "https://sendou.ink/to/9/teams/327" */
	url: string;
	/** URL for the global team page. @example "https://sendou.ink/t/moonlight" */
	teamPageUrl: string | null;
	/** Pickup team logos are only shown before the tournament starts to organizers and the team's own members. @example "https://sendou.nyc3.cdn.digitaloceanspaces.com/pickup-logo-uReSb1b1XS3TWGLCKMDUD-1719054364813.webp" */
	logoUrl: string | null;
	/** Seed of the team. Once the tournament has started, numbered within its starting bracket (division). */
	seed: number | null;
	/** Index of the bracket the team starts in, in `brackets` of GET /api/tournament/{tournamentId}. Always 0 unless the tournament has several starting brackets (divisions). */
	startingBracketIdx: number;
	/** Division of the team as shown on the site, derived from the names of its starting bracket and the brackets it leads to. Null if the tournament has only one starting bracket. @example "Division 1" */
	division: string | null;
	/** Overall placement in the tournament. Null while the team is still playing. @example 5 */
	placement: number | null;
	/** Sets and maps the team has won and lost across every bracket it played. Null before the tournament has started. */
	stats: {
		setWins: number;
		setLosses: number;
		mapWins: number;
		mapLosses: number;
	} | null;
	/** Only shown before the tournament starts to organizers and the team's own members. */
	mapPool: Array<StageWithMode> | null;
	/** Non-resetting MMR used for autoseeding: average of the members' seeding power. Ranked and unranked tournaments feed separate values. */
	seedingPower: {
		ranked: number | null;
		unranked: number | null;
	};
	members: Array<{
		userId: number;
		/** @example "Sendou" */
		name: string;
		/** `null` for a player added by the organizer of a LAN tournament without a sendou.ink account. @example "79237403620945920" */
		discordId: string | null;
		/** @example "https://sendou.nyc3.cdn.digitaloceanspaces.com/avatar-274-6fc41a44b069a0d2152ac06d1e496c6c.webp" */
		avatarUrl: string | null;
		/** @example "FI" */
		country: string | null;
		captain: boolean;
		/** Splatoon 3 splashtag as set at the time of the tournament. Only for tournaments with "Require IGN's" enabled. @example "Sendou#2955" */
		inGameName: string | null;
		/** User's pronouns. @example { "subject": "he", "object": "him" } */
		pronouns: Pronouns | null;
		/** Switch friend code used for identification purposes. Only shown to the tournament's organizers and only for 30 days after the start (120 days for leagues). @example "1234-5678-9101" */
		friendCode: string | null;
		/** @example "2024-01-12T20:00:00.000Z" */
		joinedAt: string;
	}>;
}>;

/** GET /api/tournament/{tournamentId}/players */

export type GetTournamentPlayersResponse = Array<{
	userId: number;
	matchIds: number[];
}>;

/** GET /api/tournament/{tournamentId}/casted */

export interface GetCastedTournamentMatchesResponse {
	/** Match on stream on each casting channel. Stays until the channel moves on to the next match, so it may already be finished. */
	current: Array<{
		matchId: number;
		channel: TournamentCastChannel;
	}>;
	/** Matches waiting in the channels' stream queues, in queue order. */
	future: Array<{
		matchId: number;
		channel: TournamentCastChannel;
	}>;
}

type TournamentCastChannel = {
	type: "TWITCH" | "YOUTUBE";
	/** Twitch login or YouTube channel ID. @example "iplsplatoon" */
	channelId: string;
	/** @example "https://twitch.tv/iplsplatoon" */
	url: string;
};

/** GET /api/tournament/{tournamentId}/streams */

export type GetTournamentStreamsResponse = Array<
	{
		platform: "TWITCH" | "YOUTUBE";
		/** Twitch login or YouTube channel ID. */
		channelId: string;
		/** Where the stream can be watched. @example "https://twitch.tv/iplsplatoon" */
		url: string;
		viewerCount: number;
	} & ({ type: "PLAYER"; userId: number } | { type: "CAST" })
>;

/** GET /api/tournament-match/{matchId} */

export interface GetTournamentMatchResponse {
	teamOne: TournamentMatchTeam | null;
	teamTwo: TournamentMatchTeam | null;
	/** Name of the bracket this match belongs to. @example "Alpha Bracket" */
	bracketName: string | null;
	/** Name of the round this match belongs to. @example "Grand Finals" */
	roundName: string | null;
	/** Maps already played (with their results) followed by the upcoming ones. Once the set is over, only the played maps. `null` until both teams are known. */
	mapList: Array<MapListMap> | null;
	/** @example "https://sendou.ink/to/9/matches/695" */
	url: string;
}

/** GET /api/tournament/{tournamentId}/brackets/{bracketIndex} */

export interface GetTournamentBracketResponse {
	data: TournamentBracketData;
	teams: Array<{
		id: number;
		checkedIn: boolean;
	}>;
	meta: {
		/** How many teams per group? (round robin only) */
		teamsPerGroup?: number;
		/** How many groups? (swiss only) */
		groupCount?: number;
		/** How many rounds? (swiss only) */
		roundCount?: number;
	};
}

/** GET /api/tournament/{tournamentId}/brackets/{bracketIndex}/standings */

export interface GetTournamentBracketStandingsResponse {
	finished: boolean;
	standings: Array<{
		tournamentTeamId: number;
		placement: number;
		/** (round robin & swiss only) id of the group the team played in. Placements are shared across groups, meaning e.g. every group's winner has the placement 1. */
		groupId?: number;
		stats?: {
			setWins: number;
			setLosses: number;
			mapWins: number;
			mapLosses: number;
			/** @deprecated points are no longer tracked, see koCount instead */
			points?: number;
			/** (round robin only) how many knockout wins the team has */
			koCount?: number;
			winsAgainstTied: number;
			lossesAgainstTied?: number;
			/** (swiss only) average win percentage of the team's opponents in sets, used as a tiebreaker */
			opponentSetWinPercentage?: number;
			/** (swiss only) average win percentage of the team's opponents in maps, used as a tiebreaker */
			opponentMapWinPercentage?: number;
		};
	}>;
}

/** GET /api/tournament/{tournamentId}/matches */

/** Every match of the tournament with both teams known, bracket by bracket. */
export type GetTournamentMatchesResponse = Array<{
	id: number;
	/** Index of the bracket the match belongs to. Same index as GET /api/tournament/{tournamentId}/brackets/{bracketIndex} uses. */
	bracketIdx: number;
	/** @example "Alpha Bracket" */
	bracketName: string;
	/** @example "Grand Finals" */
	roundName: string | null;
	teamOne: TournamentMatchTeam;
	teamTwo: TournamentMatchTeam;
	/** `null` while the set is in progress. */
	winnerTeamId: number | null;
	/** Maps played so far with their results, in the order they were played. Upcoming maps are not included, see GET /api/tournament-match/{matchId} for those. */
	playedMaps: Array<
		MapListMap & {
			/** Players' uploaded replays of the map, read by the sendou.ink scanner, earliest scanned first. Each player's replay is from their own point of view. Empty when none was scanned or they can no longer be watched (30 days after the upload or after a game update). */
			replays: Array<{
				/** The player whose point of view the replay is. */
				userId: number;
				/** @example "RPUJ-64TX-BB8V-S34F" */
				replayCode: string;
			}>;
		}
	>;
	/** @example "https://sendou.ink/to/9/matches/695" */
	url: string;
}>;

/** GET /api/org/{organizationId} */

export interface GetTournamentOrganizationResponse {
	id: number;
	/** @example "Dapple Productions" */
	name: string;
	description: string | null;
	/** @example "https://sendou.ink/org/dapple-productions" */
	url: string;
	/** @example "https://sendou.nyc3.cdn.digitaloceanspaces.com/gBn45bbUMXM6359ZDQS5_-1722059432073.webp" */
	logoUrl: string | null;
	members: Array<TournamentOrganizationMember>;
	socialLinkUrls: Array<string>;
}

interface TournamentOrganizationMember {
	userId: number;
	/** @example "Sendou" */
	name: string;
	/** @example "79237403620945920" */
	discordId: string;
	/** User's pronouns. @example { "subject": "he", "object": "him" } */
	pronouns: Pronouns | null;
	role: "ADMIN" | "MEMBER" | "ORGANIZER" | "STREAMER";
	roleDisplayName: string | null;
}

/* ----------------------------------------- */

type Weapon = {
	id: number;
	name: string;
};

type ProfileWeapon = Weapon & { isFiveStar: boolean };

interface GlobalTeamMembership {
	/** ID for the global team page. */
	id: number;
	/** Role of the user in the team. */
	role: TeamMemberRole | null;
}

type TeamMemberRole =
	| "CAPTAIN"
	| "CO_CAPTAIN"
	| "FRONTLINE"
	| "SLAYER"
	| "SKIRMISHER"
	| "SUPPORT"
	| "MIDLINE"
	| "BACKLINE"
	| "FLEX"
	| "SUB"
	| "COACH"
	| "CHEERLEADER";

interface SeasonalRank {
	tier: {
		name: RankTierName;
		isPlus: boolean;
	};
	/** Which season this rank is for. @example 7 */
	season: number;
}

type RankTierName =
	| "LEVIATHAN"
	| "DIAMOND"
	| "PLATINUM"
	| "GOLD"
	| "SILVER"
	| "BRONZE"
	| "IRON";

type Badge = {
	/** @example "Monday Afterparty" */
	name: string;
	count: number;
	/** @example "https://sendou-assets.nyc3.cdn.digitaloceanspaces.com/badges/monday.avif" */
	imageUrl: string;
	/** @example "https://sendou-assets.nyc3.cdn.digitaloceanspaces.com/badges/monday.gif" */
	gifUrl: string;
};

type ModeShort = "TW" | "SZ" | "TC" | "RM" | "CB";
type Stage = {
	id: number;
	name: string;
};

type StageWithMode = {
	mode: ModeShort;
	stage: Stage;
};

export type MapListMap = {
	map: StageWithMode;
	/**
	 * One of the following:
	 * - id of the team that picked the map
	 * - "DEFAULT" if it was a default map, something went wrong with the algorithm typically
	 * - "RANDOM" if it was a random map from the tournament's map pool that neither team picked
	 * - "BOTH" both teams picked the map
	 * - "TO" if it was a TO pick (from predefined maplist)
	 * - "COUNTERPICK" if it was a counterpick
	 * - "ROLL" if it was randomly selected
	 */
	source:
		| number
		| "DEFAULT"
		| "RANDOM"
		| "BOTH"
		| "TO"
		| "COUNTERPICK"
		| "ROLL";
	/** `null` if the map has not been played yet. */
	winnerTeamId: number | null;
	participatedUserIds: Array<number> | null;
	/** (round robin only) whether the map ended in a knockout. `null` if not tracked. */
	ko: boolean | null;
};

type TournamentMatchTeam = {
	id: number;
	score: number;
};

type TournamentBracket = {
	type: "double_elimination" | "single_elimination" | "round_robin" | "swiss";
	name: string;
	/** Brackets that teams advance to this one from. Absent for a starting bracket, teams join those via sign-up. */
	sources?: Array<TournamentBracketSource>;
	/** When the bracket is scheduled to start. Absent if no start time was set. @example "2024-01-12T22:00:00.000Z" */
	startTime?: string;
	/** Do teams have to check in separately for this bracket. */
	requiresCheckIn: boolean;
};

type TournamentBracketSource = {
	/** Index of the source bracket in `brackets`. Same index as GET /api/tournament/{tournamentId}/brackets/{bracketIndex} uses. */
	bracketIdx: number;
	/**
	 * Which teams of the source bracket advance to this one:
	 * - positive numbers are placements, e.g. [1, 2] = top 2. With round robin and Swiss groups they are per group, e.g. [1] = every group's winner.
	 * - negative numbers are teams eliminated from an elimination bracket in the given (losers) round, e.g. [-1, -2] = teams eliminated in rounds 1 & 2. Used for underground brackets.
	 * - empty array means teams that reached the early advance threshold of a Swiss bracket.
	 * @example [1, 2]
	 */
	placements: Array<number>;
	/** If true, the highest number in `placements` also means every placement after it, e.g. [5] = 5th place and below. */
	rest?: boolean;
};

/** Times are in seconds since the Unix epoch. */
type TournamentBracketData = Pick<BracketData, "group"> & {
	stage: Array<WithTimesInSeconds<BracketData["stage"][number], "createdAt">>;
	round: Array<
		WithTimesInSeconds<BracketData["round"][number], "isPlayableAt">
	>;
	match: Array<
		WithTimesInSeconds<
			BracketData["match"][number],
			"startedAt" | "scheduledAt"
		>
	>;
};

type WithTimesInSeconds<T, K extends keyof T> = Omit<T, K> & {
	[P in K]?: number | null;
};

/** POST /api/tournament/{id}/seeds */

export interface TournamentSeedsBody {
	/** Ids of teams not registered to the tournament are ignored. */
	tournamentTeamIds: number[];
}

/** POST /api/tournament/{id}/starting-brackets */

export interface TournamentStartingBracketsBody {
	/** Entries of teams not registered to the tournament are ignored. */
	startingBrackets: Array<{
		tournamentTeamId: number;
		startingBracketIdx: number;
	}>;
}

/** POST /api/tournament/{id}/teams/upsert */

export interface TournamentUpsertTeamBody {
	/** Present when editing an existing registration, absent when adding a new team. */
	tournamentTeamId?: number;
	/** Team name for a pickup team. Either `name` or `teamId` must be given. */
	name?: string;
	/** Linked sendou.ink team id. Name and logo are sourced from the team. */
	teamId?: number;
	/** Roster member that is the team owner/captain. */
	ownerUserId: number;
	/** Full roster; members missing from the list are removed from the team. */
	members: Array<{
		userId: number;
		inGameName?: string;
	}>;
}

/** POST /api/tournament/{id}/teams/{tournamentTeamId}/add-member */
/** POST /api/tournament/{id}/teams/{tournamentTeamId}/remove-member */

export interface TournamentTeamMemberBody {
	userId: number;
}

/** POST /api/tournament/{id}/teams/{tournamentTeamId}/update-member-ign */

export interface TournamentUpdateMemberIgnBody {
	userId: number;
	inGameName: string;
}
