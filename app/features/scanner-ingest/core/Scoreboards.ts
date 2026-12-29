import * as R from "remeda";
import { matchScoresFromObjective } from "~/components/objective-timeline-utils";
import * as ConsoleClock from "~/features/scanner/core/console-clock";
import { isSameReplayCode } from "~/features/scanner/core/replay-code";
import {
	type ScannerMatch,
	type ScannerMatchObjective,
	type ScannerMatchPlayerStatus,
	swapObjectiveSampleSides,
	swapPlayerStatusSampleSides,
} from "~/features/scanner/core/scanner-match";
import {
	isLinkableLobby,
	type ScannerLobby,
} from "~/features/scanner/scanner-types";
import type {
	AbilityWithUnknown,
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import { databaseTimestampToJavascriptTimestamp } from "~/utils/dates";
import { assertUnreachable } from "~/utils/types";
import * as Matches from "./Matches";
import * as ReplayCodes from "./ReplayCodes";

/** Of 8 player rows, how many must share name and position for a match to count as a re-detection (tolerates a couple of OCR misreads). */
const MIN_LINKED_DUPLICATE_NAME_MATCHES = 6;

/** How many players on the winning (first) resp. losing side of a scoreboard. */
const PLAYERS_PER_TEAM = 4;

/** Matches that must align with one context's games before content resolution trusts it. */
const MIN_RESOLVED_SCOREBOARDS = 2;

/**
 * Max distance between a scan's play time and a game's report for them to be the same game:
 * headroom for a slow reporter and the client's clock, still far inside the gap between two
 * plays of one map. Outside every candidate the scan stays unlinked (re-sendable) rather than
 * silently putting strangers on a match page.
 */
export const PLAYED_AT_TOLERANCE_MS = 30 * 60 * 1000;

/** Furthest a console clock is looked for from the real time: a console set to another timezone than the browser reading its screens. */
export const MAX_CONSOLE_CLOCK_OFFSET_MS = 14 * 60 * 60 * 1000;

/** How closely two pairings of a read and a game must agree on the console clock's offset: recording times are whole minutes and reports lag their game. */
const CONSOLE_CLOCK_AGREEMENT_MS = 5 * 60 * 1000;

/** Distinct games that must agree on a console clock's offset before it is trusted: a lone pairing could be a game played on that map another time. */
const CONSOLE_CLOCK_MIN_SUPPORT = 2;

/** The match context an ingest request was resolved to belong to. */
export type IngestContext =
	| { type: "tournament"; tournamentId: number }
	| { type: "sendouq"; groupMatchId: number }
	| { type: "lobby"; lobbySetId: number };

/** The reported game result an ingested match can link to. */
export type IngestableGameTarget =
	| {
			type: "tournament";
			matchGameResultId: number;
			tournamentMatchId: number;
	  }
	| { type: "sendouq"; groupMatchMapId: number; groupMatchId: number }
	| { type: "lobby"; lobbyGameId: number; lobbySetId: number; lobbyId: number };

/** A game of a tournament or SendouQ match that ingested matches can be linked to. */
export interface IngestableGame {
	target: IngestableGameTarget;
	/** 0-based index of the game within its match */
	mapIndex: number;
	mode: ModeShort;
	stageId: StageId;
	/** user ids who played the game on the winning side (a tournament game's active roster, a SendouQ group); only they can link a scan to it */
	winnerUserIds: number[];
	/** user ids who played the game on the losing side, see `winnerUserIds` */
	loserUserIds: number[];
	/** both teams' known in-game names by user id, tells whose seat a POV read marks */
	inGameNameByUserId: Map<number, string>;
	/** timestamp of the game's report: the chronological key and what a scan's play time is measured against */
	playedAt: number;
	/** winner-first row-order names of the game's earliest linked ingest that read enough names to recognize a re-detection, null when none; lets matching skip taken games yet recognize re-detections */
	linkedPlayerNames: string[] | null;
}

/** A candidate game for content resolution, tagged with its context. */
export interface IngestableGameWithContext extends IngestableGame {
	context: IngestContext;
}

export interface MatchedGame {
	/** index into the input `matches` array */
	matchIndex: number;
	game: IngestableGame;
}

/** Stable grouping/equality key for an {@link IngestContext}. */
export function contextKey(context: IngestContext): string {
	switch (context.type) {
		case "tournament":
			return `tournament:${context.tournamentId}`;
		case "sendouq":
			return `sendouq:${context.groupMatchId}`;
		case "lobby":
			return `lobby:${context.lobbySetId}`;
		default:
			assertUnreachable(context);
	}
}

/**
 * Resolves which context (tournament or SendouQ match) a request's matches belong to from content
 * alone: the POV user's reported games are grouped by context and each is scored by how many
 * matches `matchedGames` aligns with its games.
 */
export function resolveContext({
	matches,
	games,
	povUserId,
}: {
	matches: ScannerMatch[];
	games: IngestableGameWithContext[];
	povUserId: number | null;
}): IngestContext | null {
	const byContext = new Map<string, IngestableGameWithContext[]>();
	for (const game of games) {
		const key = contextKey(game.context);
		const contextGames = byContext.get(key) ?? [];
		contextGames.push(game);
		byContext.set(key, contextGames);
	}

	let best: { context: IngestContext; matched: number } | null = null;
	for (const contextGames of byContext.values()) {
		const matched = matchedGames({
			matches,
			games: contextGames,
			povUserId,
		}).length;
		if (!best || matched > best.matched) {
			best = { context: contextGames[0]!.context, matched };
		}
	}

	if (!best || best.matched < MIN_RESOLVED_SCOREBOARDS) return null;
	return best.context;
}

/**
 * Decides which game result each ingested match links to.
 *
 * Only matches with a known winner, two full teams and a play time qualify (minimap-only and VoD
 * reads never link). Matches and games are walked chronologically: each match takes the unassigned
 * game of the same mode+stage reported nearest it that the sender played on the POV seat's side,
 * none beyond `PLAYED_AT_TOLERANCE_MS`.
 *
 * A scan only links to a game its sender played: one without a POV seat (cast footage) or sent by
 * someone outside the game's active rosters never does. Other lobbies, unreadable mode/stage and
 * duplicate detections are skipped.
 *
 * Matches arrive over many requests, so games already linked are skipped — unless the incoming
 * match is a re-detection of the linked one, which lands on the same game so re-sends stay
 * idempotent and another POV's scan joins it.
 */
export function matchedGames({
	matches,
	games,
	povUserId,
}: {
	matches: ScannerMatch[];
	games: IngestableGame[];
	/** the sender, who is the POV player of the request's non-cast matches */
	povUserId: number | null;
}): MatchedGame[] {
	const views = dedupeViews(
		matches
			.map((match, matchIndex) => {
				const view = winnerFirstView(match);
				return view ? { ...view, matchIndex } : null;
			})
			.filter((view): view is TimedView => R.isNonNullish(view?.playedAt))
			.filter((view) => isLinkableLobby(view.lobby))
			.sort((a, b) => a.playedAt - b.playedAt),
	);
	const orderedGames = games.toSorted(
		(a, b) => a.playedAt - b.playedAt || a.mapIndex - b.mapIndex,
	);

	const result: MatchedGame[] = [];

	let nextGameIdx = 0;
	for (const view of views) {
		if (view.mode === null || view.stage === null) continue;

		const gameIdx = pickGame(view, orderedGames, nextGameIdx, povUserId);
		if (gameIdx === null) continue;

		result.push({ matchIndex: view.matchIndex, game: orderedGames[gameIdx]! });
		nextGameIdx = gameIdx + 1;
	}

	return result;
}

/**
 * Whether the match's play time is a battle log screen's recording time read well outside the
 * match's own detection span (`startsAt`–`endsAt`): a replay browsed later, whose time comes from
 * the console's clock as the browser's timezone reads it, so it can be off by the console's offset.
 */
export function isConsoleClockRead(match: ScannerMatch): boolean {
	if (match.playedAt === null || match.startsAt === null) return false;

	const shownFrom = match.startsAt * 1000;
	const shownTo = (match.endsAt ?? match.startsAt) * 1000;
	const distance = Math.max(
		shownFrom - match.playedAt,
		match.playedAt - shownTo,
		0,
	);

	return distance > PLAYED_AT_TOLERANCE_MS;
}

/**
 * How far the sender's console clock runs behind the real time (ms to add to its reads), told
 * by their games: every console clock read (`isConsoleClockRead`) is paired with each game it
 * could link to within `MAX_CONSOLE_CLOCK_OFFSET_MS`, and the offset taken is the one most
 * distinct reads and distinct games, paired one to one, agree on (`CONSOLE_CLOCK_MIN_SUPPORT` at
 * least). 0 without such agreement, or when the reads already land within `PLAYED_AT_TOLERANCE_MS`.
 * The client corrects this itself when the same capture played games live; a capture that only
 * browsed the battle log can't.
 */
export function consoleClockOffset({
	matches,
	games,
	povUserId,
}: {
	matches: ScannerMatch[];
	games: IngestableGame[];
	povUserId: number;
}): number {
	const pairs: ConsoleClock.ClockPairing[] = [];
	for (const [matchIndex, match] of matches.entries()) {
		if (!isConsoleClockRead(match)) continue;
		const view = winnerFirstView(match);
		if (!view || view.playedAt === null || !isLinkableLobby(view.lobby)) {
			continue;
		}

		for (const [gameIndex, game] of games.entries()) {
			if (!canLink(view, game, povUserId)) continue;

			const offset =
				databaseTimestampToJavascriptTimestamp(game.playedAt) - view.playedAt;
			if (Math.abs(offset) > MAX_CONSOLE_CLOCK_OFFSET_MS) continue;

			pairs.push({ read: matchIndex, game: gameIndex, offset });
		}
	}

	const offset = ConsoleClock.agreedOffset(pairs, {
		agreementMs: CONSOLE_CLOCK_AGREEMENT_MS,
		minSupport: CONSOLE_CLOCK_MIN_SUPPORT,
	});
	return Math.abs(offset) <= PLAYED_AT_TOLERANCE_MS ? 0 : offset;
}

/** The match with a console clock read's play time moved by `offset` (see `consoleClockOffset`); other matches as they are. */
export function withConsoleClockOffset(
	match: ScannerMatch,
	offset: number,
): ScannerMatch {
	if (offset === 0 || !isConsoleClockRead(match)) return match;

	return { ...match, playedAt: match.playedAt! + offset };
}

/**
 * The weapon the sender played in a linked game, read off the scan's POV seat. Null unless the
 * sender played on the seat's side and the seat's name isn't another roster member's: a
 * teammate's recording marks someone else's seat.
 */
export function povWeaponId({
	match,
	game,
	povUserId,
}: {
	match: ScannerMatch;
	game: IngestableGame;
	povUserId: number;
}): MainWeaponId | null {
	const view = winnerFirstView(match);
	if (!view || view.povIndex === null) return null;
	if (!senderPlayedOnPovSide(view, game, povUserId)) return null;

	const seat = view.players[view.povIndex]!;
	const seatName = Matches.normalizeInGameName(seat.name);
	const seatUserIds = [...game.inGameNameByUserId]
		.filter(
			([, inGameName]) =>
				Matches.normalizeSiteInGameName(inGameName) === seatName,
		)
		.map(([userId]) => userId);
	if (seatName && seatUserIds.length > 0 && !seatUserIds.includes(povUserId)) {
		return null;
	}

	return seat.weaponId;
}

export interface IngestedScoreboardPlayer {
	name: string;
	tournamentTeamId: number | null;
	weaponSplId: MainWeaponId | null;
	ka: number | null;
	d: number | null;
	s: number | null;
	paint: number | null;
	/** [head, clothes, shoes] ability rows gathered from the match's death screens */
	abilities?: AbilityWithUnknown[][];
	/** set via POV attribution of a linked ingested match */
	userId?: number;
}

/** A game's scoreboard derived from its linked ingested matches, the shape match pages render. Derived at read time, not stored. */
export interface IngestedScoreboardData {
	/** game scores [winner, loser] (0-100; a knockout's winner is 100) */
	scores: [number | null, number | null];
	/** scores [winner, loser] implied by the last counter reads, standing in for one missing from `scores` (see `matchScoresFromObjective`). Read without the timelines they are null when none is */
	objectiveScores: [number | null, number | null];
	/** in scoreboard order: rows 0-3 winning team, rows 4-7 losing team */
	players: IngestedScoreboardPlayer[];
	/** whether there are `objective` or `playerStatus` samples: match pages are sent the scoreboard without them, as they are most of its size */
	hasTimelines: boolean;
	/** objective-counter progress winner-first (per-team values [winner, loser], `control` 0 = winner), `t` in seconds since the game's first read (the source video is not stored). Absent when no counter was read. */
	objective?: ScannerMatchObjective;
	/** per-player special/death samples, teams winner-first, `t` on the same origin as `objective`. Absent when the icon strip was never read. */
	playerStatus?: ScannerMatchPlayerStatus;
	/** replay codes of the linked POVs that can still be watched, earliest link first. Absent when there are none. */
	replays?: IngestedReplay[];
}

/** The samples of a game's scoreboard, charted in its opened details. */
export type IngestedScoreboardTimelines = Pick<
	IngestedScoreboardData,
	"objective" | "playerStatus"
>;

/** A POV player's uploaded replay of the game. */
interface IngestedReplay {
	code: string;
	/** the POV player's in-game name as read; null when unread */
	playerName: string | null;
}

/**
 * Derives a game's scoreboard from its linked ingests: earliest link is the base, later ones
 * enrich it field-wise (Matches.mergeMatches), projected winner-first, with every linked POV seat
 * attributing its row to the POV user. `winnerTeamId`/`loserTeamId` are the result's sides
 * (tournament team or SendouQ group ids) stamped onto the rows. Every linked POV's replay code
 * still viewable at `now` is listed (see `ReplayCodes.isViewable`).
 */
export function deriveScoreboardData({
	linked,
	winnerTeamId,
	loserTeamId,
	now,
}: {
	/** in link order, earliest first */
	linked: Array<{
		data: ScannerMatch;
		povUserId: number | null;
		/** database timestamp the match was ingested at */
		createdAt: number;
	}>;
	winnerTeamId: number;
	loserTeamId: number | null;
	now: Date;
}): IngestedScoreboardData | null {
	const [first, ...rest] = linked;
	if (!first) return null;

	let merged = first.data;
	for (const other of rest) {
		merged = Matches.mergeMatches(merged, other.data);
	}

	const view = winnerFirstView(merged);
	if (!view) return null;

	const players = view.players.map(
		(player, playerIdx): IngestedScoreboardPlayer => ({
			name: player.name.trim(),
			tournamentTeamId:
				playerIdx < PLAYERS_PER_TEAM ? winnerTeamId : loserTeamId,
			weaponSplId: player.weaponId,
			ka: player.ka,
			d: player.d,
			s: player.s,
			paint: player.paint,
			...(player.abilities ? { abilities: player.abilities } : null),
		}),
	);

	attributePovUsers(players, linked);

	const replays = viewableReplays({ players, linked, now });

	return {
		scores: view.scores,
		objectiveScores: matchScoresFromObjective(view.objective?.samples ?? []),
		players,
		hasTimelines: Boolean(view.objective || view.playerStatus),
		...(view.objective ? { objective: view.objective } : null),
		...(view.playerStatus ? { playerStatus: view.playerStatus } : null),
		...(replays.length > 0 ? { replays } : null),
	};
}

/**
 * A linked match's players winner-first in row order (unread names as ""), the game's
 * `linkedPlayerNames`. Null when it can't form a view or read too few names to ever recognize
 * a re-detection: such a read must not lock the game against every other POV's scan.
 */
export function recognizablePlayerNames(match: ScannerMatch): string[] | null {
	const view = winnerFirstView(match);
	if (!view) return null;

	const names = view.players.map((player) => player.name.trim());
	const readNamesCount = names.filter((name) =>
		Matches.normalizeInGameName(name),
	).length;
	if (readNamesCount < MIN_LINKED_DUPLICATE_NAME_MATCHES) return null;

	return names;
}

/** Winner-first row view of a match (unread names as ""). Null when it can't link: unknown winner or a team not fully seen. */
interface WinnerFirstView {
	lobby: ScannerLobby | null;
	mode: ModeShort | null;
	stage: StageId | null;
	/** game scores [winner, loser] from the match's "Score:" banner */
	scores: [number | null, number | null];
	players: WinnerFirstPlayer[];
	/** counter progress with both the sides and `t` already winner-first */
	objective: ScannerMatchObjective | null;
	/** status samples winner-first, on the same rebased `t` axis */
	playerStatus: ScannerMatchPlayerStatus | null;
	povIndex: number | null;
	/** wall-clock ms the game was played, when the read carried a clock at all */
	playedAt: number | null;
}

interface TimedView extends WinnerFirstView {
	matchIndex: number;
	playedAt: number;
}

interface WinnerFirstPlayer {
	name: string;
	weaponId: MainWeaponId | null;
	paint: number | null;
	ka: number | null;
	d: number | null;
	s: number | null;
	abilities?: AbilityWithUnknown[][];
}

function winnerFirstView(match: ScannerMatch): WinnerFirstView | null {
	if (match.winner === null) return null;
	const winners = match.teams[match.winner];
	const losers = match.teams[match.winner === 0 ? 1 : 0];
	if (
		winners.players.length !== PLAYERS_PER_TEAM ||
		losers.players.length !== PLAYERS_PER_TEAM
	) {
		return null;
	}

	const progressFirstT = firstProgressT(match);

	return {
		lobby: match.lobby,
		mode: match.mode,
		stage: match.stage,
		scores: [
			match.matchScores?.[match.winner] ?? null,
			match.matchScores?.[match.winner === 0 ? 1 : 0] ?? null,
		],
		players: [...winners.players, ...losers.players].map((player) => ({
			...player,
			name: player.name ?? "",
		})),
		objective: winnerFirstObjective(
			match.objective,
			match.winner,
			progressFirstT,
		),
		playerStatus: winnerFirstPlayerStatus(
			match.playerStatus ?? null,
			match.winner,
			progressFirstT,
		),
		povIndex:
			match.pov === null
				? null
				: match.pov.team === match.winner
					? match.pov.index
					: PLAYERS_PER_TEAM + match.pov.index,
		playedAt: match.playedAt,
	};
}

/** Shared `t` origin of a match's progress series: the earliest counter or status read. */
function firstProgressT(match: ScannerMatch): number {
	const ts = [
		...(match.objective?.samples ?? []).map((sample) => sample.t),
		...(match.playerStatus?.samples ?? []).map((sample) => sample.t),
	];
	return ts.length > 0 ? Math.min(...ts) : 0;
}

/** Counter samples winner-first with `t` rebased to the game's first progress read. */
function winnerFirstObjective(
	objective: ScannerMatchObjective | null,
	winner: 0 | 1,
	firstT: number,
): ScannerMatchObjective | null {
	if (!objective || objective.samples.length === 0) return null;

	return {
		mode: objective.mode,
		samples: objective.samples.map((sample) => {
			const winnerFirst =
				winner === 1 ? swapObjectiveSampleSides(sample) : sample;
			return { ...winnerFirst, t: sample.t - firstT };
		}),
	};
}

/** The status samples winner-first on the shared rebased `t` axis. */
function winnerFirstPlayerStatus(
	playerStatus: ScannerMatchPlayerStatus | null,
	winner: 0 | 1,
	firstT: number,
): ScannerMatchPlayerStatus | null {
	if (!playerStatus || playerStatus.samples.length === 0) return null;

	return {
		samples: playerStatus.samples.map((sample) => {
			const winnerFirst =
				winner === 1 ? swapPlayerStatusSampleSides(sample) : sample;
			return { ...winnerFirst, t: sample.t - firstT };
		}),
	};
}

/**
 * Attributes each linked POV seat to its user on the merged rows: unique name match picks the
 * row, else the seat's own winner-first position when names don't contradict. Already attributed
 * rows and already present users are left alone (first link wins).
 */
function attributePovUsers(
	players: IngestedScoreboardPlayer[],
	linked: Array<{ data: ScannerMatch; povUserId: number | null }>,
) {
	for (const { data, povUserId } of linked) {
		if (povUserId === null || data.pov === null) continue;
		const view = winnerFirstView(data);
		if (!view || view.povIndex === null) continue;
		if (players.some((player) => player.userId === povUserId)) continue;

		const povName = Matches.normalizeInGameName(
			view.players[view.povIndex]!.name,
		);
		const index = attributionIndex(players, povName, view.povIndex);
		if (index === null || players[index]!.userId !== undefined) continue;

		players[index] = { ...players[index]!, userId: povUserId };
	}
}

function viewableReplays({
	players,
	linked,
	now,
}: {
	players: IngestedScoreboardPlayer[];
	linked: Array<{
		data: ScannerMatch;
		povUserId: number | null;
		createdAt: number;
	}>;
	now: Date;
}): IngestedReplay[] {
	const result: IngestedReplay[] = [];

	for (const { data, povUserId, createdAt } of linked) {
		const code = data.replayCode?.trim();
		if (!code) continue;
		if (!ReplayCodes.isViewable({ uploadedAt: createdAt, now })) continue;
		if (result.some((replay) => isSameReplayCode(replay.code, code))) continue;

		const attributedName =
			povUserId !== null
				? players.find((player) => player.userId === povUserId)?.name
				: undefined;
		const ownPovName = data.pov
			? data.teams[data.pov.team].players[data.pov.index]?.name?.trim()
			: undefined;

		result.push({ code, playerName: attributedName || ownPovName || null });
	}

	return result;
}

function attributionIndex(
	players: IngestedScoreboardPlayer[],
	povName: string,
	fallbackIndex: number,
): number | null {
	if (povName) {
		const hits = players.flatMap((player, index) =>
			Matches.normalizeInGameName(player.name) === povName ? [index] : [],
		);
		if (hits.length === 1) return hits[0]!;
	}

	const fallback = players[fallbackIndex];
	if (!fallback) return null;
	const fallbackName = Matches.normalizeInGameName(fallback.name);
	if (povName && fallbackName && fallbackName !== povName) return null;
	return fallbackIndex;
}

/** Drops re-detections of the same game within one request, with the same OCR-jitter tolerance as isLinkedDuplicate. */
function dedupeViews(sorted: TimedView[]): TimedView[] {
	const result: TimedView[] = [];

	for (const view of sorted) {
		const isDuplicate = result.some(
			(other) =>
				other.mode === view.mode &&
				other.stage === view.stage &&
				isLinkedDuplicate(
					view,
					other.players.map((player) => player.name),
				),
		);
		if (!isDuplicate) result.push(view);
	}

	return result;
}

/**
 * Index of the game `view` links to, or null. Only games from `from` on are considered so two
 * scans of one request never take the same game. The candidate reported nearest the scan's play
 * time wins, which keeps two plays of one map apart.
 */
function pickGame(
	view: TimedView,
	orderedGames: IngestableGame[],
	from: number,
	povUserId: number | null,
): number | null {
	let best: { index: number; distance: number } | null = null;

	for (let i = from; i < orderedGames.length; i++) {
		const game = orderedGames[i]!;
		if (!canLink(view, game, povUserId)) continue;

		const distance = Math.abs(
			view.playedAt - databaseTimestampToJavascriptTimestamp(game.playedAt),
		);
		if (distance > PLAYED_AT_TOLERANCE_MS) continue;
		if (!best || distance < best.distance) best = { index: i, distance };
	}

	return best?.index ?? null;
}

/** Same map, played by the sender on the POV seat's side; an already linked game only as a re-detection of the scan on it. */
function canLink(
	view: WinnerFirstView,
	game: IngestableGame,
	povUserId: number | null,
): boolean {
	if (game.mode !== view.mode || game.stageId !== view.stage) return false;
	if (!senderPlayedOnPovSide(view, game, povUserId)) return false;

	if (game.linkedPlayerNames) {
		return isLinkedDuplicate(view, game.linkedPlayerNames);
	}

	return true;
}

/**
 * Whether the sender played the game on the side the POV seat is on. False without a POV seat or
 * a sender, or when the sender is in neither active roster.
 */
// TODO: revisit linking cast footage (no POV seat, sent by staff) too, e.g. by its in-game names
function senderPlayedOnPovSide(
	view: WinnerFirstView,
	game: IngestableGame,
	povUserId: number | null,
): boolean {
	if (povUserId === null || view.povIndex === null) return false;

	const povOnWinningSide = view.povIndex < PLAYERS_PER_TEAM;
	if (game.winnerUserIds.includes(povUserId)) return povOnWinningSide;
	if (game.loserUserIds.includes(povUserId)) return !povOnWinningSide;
	return false;
}

/** Re-detection check: enough rows share name and position. Positional so two games between the same eight players stay apart. */
function isLinkedDuplicate(view: WinnerFirstView, linkedPlayerNames: string[]) {
	const matches = view.players.filter((player, i) => {
		const name = Matches.normalizeInGameName(player.name);
		const linkedName = linkedPlayerNames[i]
			? Matches.normalizeInGameName(linkedPlayerNames[i]!)
			: "";
		return name !== "" && name === linkedName;
	}).length;

	return matches >= MIN_LINKED_DUPLICATE_NAME_MATCHES;
}
