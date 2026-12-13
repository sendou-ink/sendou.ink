import type { Pronouns } from "~/db/tables-json";
import type {
	BroadcastInk,
	BroadcastMap,
	BroadcastObjectiveRead,
	BroadcastSettings,
	BroadcastState,
	BroadcastTeam,
	BroadcastView,
	ProducerState,
} from "~/features/broadcast/broadcast-types";
import type { ClipMoment } from "~/features/scanner/core/clips/moments";
import type { StreamQueueBoardChannel } from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import type {
	AbilityWithUnknown,
	MainWeaponId,
	ModeShort,
} from "~/modules/in-game-lists/types";
import type {
	BROADCAST_SCENES,
	BROADCAST_TEAM_SHOWCASES,
} from "./broadcast-cast-constants";

export type CastScene = (typeof BROADCAST_SCENES)[number];

/**
 * What the bracket scene shows of one side of an elimination bracket: nothing, the rounds still being played, or
 * every round from the one at this index of the side on (`0` every round).
 */
export type BroadcastBracketSideFocus = "hidden" | "remaining" | number;

/** Of single elimination only `winners` applies, its one side never hidden. */
export type BroadcastBracketSidesFocus = Record<
	BroadcastBracketSide["type"],
	BroadcastBracketSideFocus
>;

type BroadcastTeamPick = "left" | "right" | number;

export type BroadcastTeamShowcaseType =
	(typeof BROADCAST_TEAM_SHOWCASES)[number];

/** What the producer controls of one cast scene, see `ProducerState`. */
export interface CastProducerState extends ProducerState<CastScene> {
	/** Bracket of the bracket scene, `null` follows the featured match's. */
	bracketIdx: number | null;
	bracketSides: BroadcastBracketSidesFocus;
	/** Clip the replays scene plays, `null` leaves the footage under it to OBS. */
	clip: BroadcastClip | null;
	/** Team of the team scene: one of the featured match's by its side (following the match cast), or any by its id. */
	teamPick: BroadcastTeamPick;
	/** What the team scene shows next to the mode record, the first available one in its place when not available. */
	teamShowcase: BroadcastTeamShowcaseType;
}

/** A clip the scanner cut, as the dashboard in its browser picked it for the replays scene. */
export interface BroadcastClip {
	/** The overlays get the clip's video by it, see `ClipTransfer`. */
	id: string;
	durationMs: number;
	kills: number;
	/** What the clip shows, best first. */
	moments: ClipMoment[];
}

export interface CastBroadcastSettings extends BroadcastSettings {
	/** Message of the full screen scenes, e.g. "Top 8 starts at 18:00 CEST". */
	headline: string;
	/** What the now playing line says while no music plays from the dashboard, e.g. the song played on the producer's computer. */
	nowPlaying: string;
	/** In the camera frames of the casters scene, one frame per caster. */
	casters: BroadcastCasterSetting[];
	/** Silences every caster's VDO.ninja audio on air, their volumes kept for when they're unmuted. */
	areCastersMuted: boolean;
}

export interface BroadcastCasterSetting {
	userId: number;
	/** VDO.ninja view link of their camera and microphone, `null` when they're heard some other way. */
	vdoNinjaUrl: string | null;
	/** Shows their avatar lighting up as they speak in place of their camera, e.g. when they have none. */
	isAudioOnly: boolean;
	/** 0-100, of their camera's audio on air. */
	volume: number;
}

/** Full snapshot pushed to every client of a cast broadcast's stream. */
export interface CastBroadcastState
	extends BroadcastState<CastProducerState, CastBroadcastSettings> {
	/** `settings.casters` in order, users that no longer exist left out. */
	casters: BroadcastCaster[];
	/** What the bracket scene shows in each view, `null` without a showable bracket. */
	bracket: Record<BroadcastView, BroadcastBracket | null>;
	/** What the team scene shows in each view, `null` when the view is on another scene or the team is not found. */
	team: Record<BroadcastView, BroadcastTeamSpotlight | null>;
	/** The tournament's other matches being played, what the "elsewhere" ticker shows. */
	otherMatches: BroadcastOtherMatch[];
	/** The channel's stream queue as the dashboard shows it next to the featured match. */
	streamQueue: BroadcastStreamQueue;
}

export interface BroadcastStreamQueue {
	/** The match Next match puts on stream, `null` when none. */
	upNext: BroadcastUpNextMatch | null;
	/** How many matches wait in the queue after the on-stream one, flagged entries left out. */
	queuedCount: number;
	/** Why Next match can't be used right now, `null` when it can. */
	nextBlockedReason: StreamQueueBoardChannel["nextBlockedReason"];
	/** Name of the LAN station playing the queue, whose matches go on stream by themselves: no Next match then. */
	stationName: string | null;
}

interface BroadcastUpNextMatch {
	id: number;
	/** In bracket order, a team not decided yet is the bracket's estimate, `null` when there is none. */
	teams: [BroadcastUpNextTeam | null, BroadcastUpNextTeam | null];
}

interface BroadcastUpNextTeam {
	name: string;
	/** The bracket's estimate of who plays the match, not decided yet. */
	isEstimate: boolean;
}

/** A game of the featured match, what the results scene shows: as the scanner read it, or as reported without one. */
export interface BroadcastGameResult {
	/** The set's game it was, 1 for the first. `null` when not known. */
	gameNumber: number | null;
	/** Ink colors the game was played in, `null` when none were picked for it. */
	ink: BroadcastInk | null;
	/** `null` when neither read nor picked. */
	map: BroadcastMap | null;
	/** Index of the winning team in bracket order, `null` when not known. */
	winner: 0 | 1 | null;
	isKnockout: boolean;
	/** In bracket order. */
	teams: [BroadcastGameResultTeam, BroadcastGameResultTeam];
	/** Objective counter reads over the game, scores in bracket order. Empty when none were read. */
	objective: BroadcastObjectiveRead[];
}

export interface BroadcastGameResultTeam {
	/** 0-100, how much of the counter the team took. `null` when not read. */
	score: number | null;
	players: BroadcastGameResultPlayer[];
}

export interface BroadcastGameResultPlayer {
	/** In-game name, `null` when neither read nor known from the roster. */
	name: string | null;
	weaponSplId: MainWeaponId | null;
	/** Main abilities of the head, clothes and shoes, empty when not read. */
	abilities: AbilityWithUnknown[];
}

export interface BroadcastCaster extends BroadcastCasterSetting {
	name: string;
	avatarUrl: string | null;
	pronouns: Pronouns | null;
	/** Of their sendou.ink user page, `null` when they haven't set one. */
	customUrl: string | null;
}

/** What the bracket scene shows: a single or double elimination bracket, or one group of a round robin or Swiss bracket. */
export type BroadcastBracket =
	| BroadcastEliminationBracket
	| BroadcastRoundRobinBracket
	| BroadcastSwissBracket;

/** An elimination bracket (one group of it) laid out as the producer's focus shows it. */
export interface BroadcastEliminationBracket {
	type: "elimination";
	idx: number;
	name: string;
	/** Winners (ending with the grand finals) first, then losers. Only the sides in focus. Single elimination's one side is winners. */
	sides: BroadcastBracketSide[];
}

/** One group of a round robin or Swiss bracket, as far as the view shows the featured match. */
interface BroadcastGroupBracket {
	idx: number;
	name: string;
	/** E.g. 1 for group A, `null` when the bracket has only one group. */
	groupNumber: number | null;
	/**
	 * Runs of the standings shown, best first. Of a big group only the rows around the featured match's teams (or the
	 * top), two runs when its teams are far apart.
	 */
	standings: BroadcastStandingsRun[];
	/** Teams of the standings left out below the last run. */
	standingsHiddenBelow: number;
}

export interface BroadcastRoundRobinBracket extends BroadcastGroupBracket {
	type: "round_robin";
	/** Every round of the group, of a big group only the ones around the round being played. */
	rounds: BroadcastGroupRound[];
}

export interface BroadcastSwissBracket extends BroadcastGroupBracket {
	type: "swiss";
	/** The round shown: the featured match's, or else the last one paired. `null` before any is. */
	roundNumber: number | null;
	roundCount: number;
	/** The round's matches by the record their teams went into it with, best first. Byes left out. */
	pools: BroadcastSwissPool[];
}

interface BroadcastStandingsRun {
	/** Teams of the standings left out between the run before (or the top) and this one. */
	hiddenAbove: number;
	standings: BroadcastStanding[];
}

export interface BroadcastStanding {
	placement: number;
	team: BroadcastBracketTeam;
	setWins: number;
	setLosses: number;
	mapWins: number;
	mapLosses: number;
}

interface BroadcastGroupRound {
	id: number;
	/** 1 for the group's first round. */
	number: number;
	/** Byes left out. */
	matches: BroadcastBracketMatch[];
}

interface BroadcastSwissPool {
	wins: number;
	losses: number;
	matches: BroadcastBracketMatch[];
}

export interface BroadcastBracketSide {
	type: "winners" | "losers";
	/** Matches of the side's tallest round, every round's matches spread over this many slots. */
	slotCount: number;
	rounds: BroadcastBracketRound[];
}

export interface BroadcastBracketRound {
	id: number;
	/** E.g. "WB Semis" or "Grand Finals". */
	name: string;
	/** How its matches lead to the next round's: two into one or one to one, `null` for the side's last round. */
	connector: "pairs" | "straight" | null;
	/** `null` is a bye, kept in so the matches line up with the rounds next to them. */
	matches: Array<BroadcastBracketMatch | null>;
}

export interface BroadcastBracketMatch {
	id: number;
	/** In bracket order, `null` when not decided yet. */
	teams: [BroadcastBracketTeam | null, BroadcastBracketTeam | null];
	/** In bracket order, `null` before the set started. */
	scores: [number, number] | null;
	/** Index of the winning team in bracket order. */
	winner: 0 | 1 | null;
	isFeatured: boolean;
	/** Connected to a match of the previous round shown, which a team advances from. */
	isFed: boolean;
}

/** One team's tournament so far, what the team scene shows. */
export interface BroadcastTeamSpotlight {
	team: BroadcastTeam;
	/** Over the sets played, as far as the view shows the featured match. */
	record: BroadcastTeamRecord;
	/** Games won and lost per mode, in the modes' usual order. Modes not played are left out, all of them in a one mode tournament. */
	modes: Array<{ mode: ModeShort; wins: number; losses: number }>;
	showcase: BroadcastTeamShowcase;
	/** In the order the team played them, ending with the set being played or the next one when known. */
	sets: BroadcastTeamSet[];
}

/** What the team scene shows next to the mode record, see `BROADCAST_TEAM_SHOWCASES`. */
export type BroadcastTeamShowcase =
	| {
			type: "mapPool";
			/** Maps the team picked for the tournament's map lists, empty before the tournament starts. */
			maps: BroadcastMap[];
	  }
	| {
			type: "seriesResults";
			/** E.g. "In The Zone". */
			seriesName: string;
			/** Of the members' earlier events of the series. */
			results: BroadcastPlayerResult[];
	  }
	| { type: "highlightedResults"; results: BroadcastPlayerResult[] };

/** A result of one or more members of the team, see `TeamShowcase.bestResults`. */
export interface BroadcastPlayerResult {
	eventName: string;
	logoUrl: string | null;
	/** Timestamp (ms) of the event's start. */
	startTime: number;
	placement: number;
	/** Teams of the event, `null` when not known. */
	participantCount: number | null;
	/** Members of the team who got the result, in the roster's order. */
	userIds: number[];
}

export interface BroadcastTeamRecord {
	setWins: number;
	setLosses: number;
	mapWins: number;
	mapLosses: number;
}

export interface BroadcastTeamSet {
	matchId: number;
	/** E.g. "Main bracket · WB Semis", see `roundLabel`. */
	roundLabel: string;
	/** `null` when not decided yet. */
	opponent: BroadcastBracketTeam | null;
	/** The team's first. */
	scores: [number, number];
	status: "win" | "loss" | "live" | "upcoming";
	/** Reported games in playing order. */
	games: Array<BroadcastMap & { isWin: boolean }>;
}

export interface BroadcastOtherMatch {
	id: number;
	/** E.g. "WB Semis". */
	roundName: string | null;
	/** In bracket order, `null` when not decided yet. */
	teams: [BroadcastOtherMatchTeam | null, BroadcastOtherMatchTeam | null];
	/** In bracket order. */
	scores: [number, number];
	/** Index of the winning team in bracket order, `null` while the set is being played. */
	winner: 0 | 1 | null;
}

export type BroadcastOtherMatchTeam = Pick<BroadcastTeam, "name" | "seed">;

export type BroadcastBracketTeam = Pick<
	BroadcastTeam,
	"id" | "name" | "logoUrl" | "seed"
>;
