import * as R from "remeda";
import {
	BROADCAST_ADVANCES,
	BROADCAST_AUTO_TAKE_GRACE_MS,
	BROADCAST_GAME_END_MAX_AGE_MS,
	BROADCAST_TAKE_AFTER_AUTO_TAKE_MS,
	BROADCAST_TAKE_AFTER_TAKE_MS,
	BROADCAST_TRANSITION_TIMING,
} from "../broadcast-constants";
import type {
	BroadcastAdvance,
	BroadcastGameSignal,
	BroadcastGameSummary,
	BroadcastInkColorKey,
	BroadcastStoredState,
	BroadcastTakeSource,
	LiveResults,
	ProducerState,
} from "../broadcast-types";
import * as InkColor from "./InkColor";
import * as SetProgress from "./SetProgress";

/** The moment of a game's end the cut away from it belongs at, see {@link applyGameSignal}. */
const GAME_END_CUT_TRIGGER = "juddFlag";

/**
 * How a scene set's producer moves between its scenes, which the producer functions take first. Its items are the
 * scene set's `ProducerState`, with the fields its scenes are set up with.
 */
export interface Rules<Item extends ProducerState> {
	/** What is on air (`live`) and staged (`next`) on a broadcast nothing has been written to yet. */
	initial: { live: Omit<Item, "id">; next: Omit<Item, "id"> };
	/** The scene that logically follows each scene, staged after it when nothing is queued (e.g. rosters → game). */
	sceneAfter: Record<Item["scene"], Item["scene"]>;
	/** The scene showing the game itself: goes on air as the scanner sees the game start, the scene after it as the game ends. */
	gameScene: Item["scene"];
	/** How long the item's scene runs, when some scenes last as long as their footage instead of a given duration. */
	lengthMs?(item: Item): number | null;
	/** The item without what doesn't carry over to the item following it (e.g. a clip picked for it). */
	followedBy?(item: Item): Item;
	/** Whether the item's scene shows the featured match, so it can't go on air without one. */
	needsMatch?(item: Item): boolean;
	/** Staged instead of the scene that logically follows when that one needs the featured match and there is none. */
	sceneWithoutMatch?: Item["scene"];
	/**
	 * Whether the scene stays on air until a Take, whatever happens meanwhile (e.g. technical difficulties): what is
	 * staged after it waits for a Take unless the producer picks otherwise for it (see `ProducerState.isAdvancePicked`).
	 */
	staysUntilTake?(scene: Item["scene"]): boolean;
	/**
	 * Whether the scene is shown between two games (e.g. a game's result), which a game starting cuts away from
	 * whatever is staged, see {@link applyGameSignal}.
	 */
	isBetweenGames?(scene: Item["scene"]): boolean;
}

/** Fields of a staged item the producer edits, see {@link editItem}. */
export type ItemPatch<Item extends ProducerState> = Partial<Omit<Item, "id">>;

/** State of a broadcast nothing has been written to yet, see `Rules.initial`. */
export function initialState<Item extends ProducerState>(
	rules: Rules<Item>,
): BroadcastStoredState<Item> {
	return {
		takeId: 0,
		takenAt: null,
		takenBy: null,
		live: { ...rules.initial.live, id: 1 } as Item,
		next: { ...rules.initial.next, id: 2 } as Item,
		queue: [],
		lastItemId: 2,
		liveResults: null,
		ink: null,
		swapSides: false,
		swapSidesMatchId: null,
		scannedGame: null,
		scannerGameId: null,
		sceneDurations: {},
		music: null,
	};
}

/**
 * Stored state with the producer fields added after it was written filled in with their defaults. The state is the
 * one the scene set of the rules wrote.
 */
export function withDefaults<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState,
): BroadcastStoredState<Item> {
	const initial = initialState(rules);
	const stored = state as BroadcastStoredState<Item>;
	// sides were set per item before they applied to the whole broadcast
	const itemSwapSides = (
		stored.live as unknown as { swapSides?: boolean } | undefined
	)?.swapSides;

	return {
		...initial,
		...stored,
		swapSides: stored.swapSides ?? itemSwapSides ?? initial.swapSides,
		live: { ...initial.live, ...stored.live },
		next: { ...initial.next, ...stored.next },
		queue: (stored.queue ?? []).map((item) => ({ ...initial.next, ...item })),
	};
}

/** Whether the match's sides are swapped: only when the producer swapped them for it. */
export function swapSidesOf(
	state: Pick<BroadcastStoredState, "swapSides" | "swapSidesMatchId">,
	matchId: number | null,
) {
	return (
		state.swapSides &&
		(state.swapSidesMatchId === null || state.swapSidesMatchId === matchId)
	);
}

/**
 * Puts the staged state on air, along with the match results next showed. The first queued item gets staged, or
 * without one the scene that logically follows (e.g. rosters → game → rosters, see `Rules.sceneWithoutMatch`).
 */
export function take<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	{
		liveResults,
		now,
		hasMatch,
		by,
	}: {
		liveResults: LiveResults | null;
		now: number;
		hasMatch: boolean;
		by: BroadcastTakeSource;
	},
): BroadcastStoredState<Item> {
	const [queued, ...queue] = state.queue;
	const next =
		queued ??
		followingItem(rules, state, state.next, {
			id: state.lastItemId + 1,
			hasMatch,
		});

	return {
		...state,
		takeId: state.takeId + 1,
		takenAt: now,
		takenBy: by,
		live: state.next,
		next,
		queue,
		lastItemId: Math.max(state.lastItemId, next.id),
		liveResults,
	};
}

/**
 * Id of the match on air: the one the last Take put there, whatever got featured since (another match getting cast
 * goes on air with the next Take), `null` when that Take had none. Before the first Take on air follows the featured
 * match.
 */
export function onAirMatchId(
	state: Pick<BroadcastStoredState, "takeId" | "liveResults">,
	featuredMatchId: number | null,
): number | null {
	if (state.takeId === 0) return featuredMatchId;

	return state.liveResults?.matchId ?? null;
}

/**
 * The results a Take or "show now" puts on air: the ones the producer's dashboard showed of `matchId` (the featured
 * match for a Take, the one on air for "show now"), but never fewer than are on air of it already, as a dashboard behind
 * on the reports would take the score back. `undefined` when the dashboard showed another match, the press being
 * meant for something else.
 */
export function resultsToAir(
	state: Pick<BroadcastStoredState, "takeId" | "liveResults">,
	{
		requested,
		matchId,
		featuredMatchId,
		reportedCount,
	}: {
		/** The match and result count the dashboard showed, `null` for no match. */
		requested: LiveResults | null;
		matchId: number | null;
		featuredMatchId: number | null;
		/** How many results of `matchId` are reported. */
		reportedCount: number;
	},
): LiveResults | null | undefined {
	if ((requested?.matchId ?? null) !== matchId) return undefined;
	if (!requested) return null;

	const onAirCount =
		onAirMatchId(state, featuredMatchId) === requested.matchId
			? SetProgress.liveResultCount({
					liveResults: state.liveResults,
					matchId: requested.matchId,
					resultCount: reportedCount,
				})
			: 0;

	return {
		matchId: requested.matchId,
		count: Math.max(requested.count, onAirCount),
	};
}

/**
 * Why a producer's Take at `now` is refused, as it was most likely meant for what is already on air: it comes right
 * after Next went on air by itself (`afterAutoTake`), or right after another Take (`afterTake`, e.g. a held key
 * repeating it). `null` when it goes ahead.
 */
export function takeRefusal(
	state: Pick<BroadcastStoredState, "takenAt" | "takenBy">,
	now: number,
): "afterAutoTake" | "afterTake" | null {
	if (state.takenAt === null) return null;

	const sinceTake = now - state.takenAt;
	const isAutomatic = state.takenBy === "timer" || state.takenBy === "game";
	if (isAutomatic && sinceTake < BROADCAST_TAKE_AFTER_AUTO_TAKE_MS) {
		return "afterAutoTake";
	}
	if (sinceTake < BROADCAST_TAKE_AFTER_TAKE_MS) return "afterTake";

	return null;
}

/** Whether a Take can put the staged item on air: one showing the featured match (see `Rules.needsMatch`) only with one. */
export function canTake<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	{ hasMatch }: { hasMatch: boolean },
) {
	return hasMatch || !rules.needsMatch?.(state.next);
}

/**
 * How long the item's scene runs before the item after it can go on air by itself: the duration it was given, unless
 * the scene lasts as long as its footage (see `Rules.lengthMs`). `null` runs until a Take.
 */
export function lengthMs<Item extends ProducerState>(
	rules: Rules<Item>,
	item: Item,
) {
	return rules.lengthMs ? rules.lengthMs(item) : item.durationMs;
}

/** When the scene on air started (epoch ms): once the transition of the Take that put it on air revealed it. */
export function liveStartedAt(state: BroadcastStoredState) {
	if (state.takenAt === null) return null;

	return (
		state.takenAt + BROADCAST_TRANSITION_TIMING[state.live.transition].inMs
	);
}

/** When the scene on air has run its length (epoch ms), `null` when it runs until a Take. */
export function liveEndsAt<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
) {
	const startedAt = liveStartedAt(state);
	const length = lengthMs(rules, state.live);
	if (startedAt === null || length === null) return null;

	return startedAt + length;
}

/**
 * When the staged item goes on air by itself (epoch ms): its transition timed to hide the scene on air as that one
 * ends. `null` when it waits for a Take or a game event (see {@link applyGameSignal}), can't go on air (see
 * {@link canTake}). A time already past goes on air only within the grace of
 * {@link isAutoTakeLapsed}.
 */
export function autoTakeAt<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	{ hasMatch }: { hasMatch: boolean },
) {
	if (!canTake(rules, state, { hasMatch })) return null;

	const endsAt = liveEndsAt(rules, state);
	if (
		effectiveAdvance(rules, state.live, state.next) !== "timer" ||
		endsAt === null ||
		state.takenAt === null
	) {
		return null;
	}

	const { outMs } = BROADCAST_TRANSITION_TIMING[state.next.transition];

	return Math.max(state.takenAt, endsAt - outMs);
}

/**
 * Whether the automatic Take due at `takeAt` (see {@link autoTakeAt}) no longer goes on air by itself at `now`, its
 * time having passed more than {@link BROADCAST_AUTO_TAKE_GRACE_MS} ago: it came while Next couldn't go on air
 * (held, missing its match, nobody connected), and a change making it possible later must not cut to Next out of the
 * blue. One due within `catchUp` (epoch ms, both ends included) still goes on air, e.g. one that came due while the
 * server restarted.
 */
export function isAutoTakeLapsed(
	takeAt: number,
	{
		now,
		catchUp = null,
	}: { now: number; catchUp?: { from: number; to: number } | null },
) {
	if (catchUp && takeAt >= catchUp.from && takeAt <= catchUp.to) return false;

	return now - takeAt > BROADCAST_AUTO_TAKE_GRACE_MS;
}

/**
 * Which game event the scanner reporting puts the item on air, given the item before it: the game scene (see
 * `Rules.gameScene`) goes on air as the game starts, the scene after it as the game ends. `null` between two scenes
 * without a game.
 */
export function gameCue<Item extends ProducerState>(
	rules: Rules<Item>,
	before: Pick<Item, "scene">,
	item: Pick<Item, "scene">,
): "start" | "end" | null {
	const { gameScene } = rules;
	if (item.scene === gameScene && before.scene !== gameScene) return "start";
	if (before.scene === gameScene && item.scene !== gameScene) return "end";

	return null;
}

/**
 * What puts the item on air besides a Take, given the item before it. An advance that can't happen there waits for a
 * Take: a timer after a scene running until a Take, a game event between scenes without a game. After a scene staying
 * on air until a Take (see `Rules.staysUntilTake`) only one the producer picked applies.
 */
export function effectiveAdvance<Item extends ProducerState>(
	rules: Rules<Item>,
	before: Item,
	item: Item,
): BroadcastAdvance {
	if (rules.staysUntilTake?.(before.scene) && !item.isAdvancePicked) {
		return "take";
	}
	if (item.advance === "timer" && lengthMs(rules, before) === null) {
		return "take";
	}
	if (item.advance === "game" && gameCue(rules, before, item) === null) {
		return "take";
	}

	return item.advance;
}

/**
 * The advances the item can be set to after the item before it, in {@link BROADCAST_ADVANCES} order: a Take always,
 * a timer after a scene with a length, a game event where a game starts or ends between them.
 */
export function advanceOptions<Item extends ProducerState>(
	rules: Rules<Item>,
	before: Item,
	item: Item,
): BroadcastAdvance[] {
	return BROADCAST_ADVANCES.filter(
		(advance) =>
			advance === "take" ||
			(advance === "timer" && lengthMs(rules, before) !== null) ||
			(advance === "game" && gameCue(rules, before, item) !== null),
	);
}

/**
 * What the scanner seeing a game start or end changes. The ink read (with the start or after it) colors the game
 * (Color Lock carrying over from the broadcast's previous game, see `InkColor.closestPair`). A start or end
 * the staged item waits for puts it on air right away, not when the item can't go on air (see {@link canTake}). The
 * scanner reports a game's end once per moment of it (`trigger`), the cut away from the game belonging at Judd
 * raising the flag for the winner, the moment viewers wait for. A game starting also cuts to the game from a scene
 * shown between games (see `Rules.isBetweenGames`) when the game isn't what goes on air next: the items staged ahead
 * of the first staged game item are dropped (all of them without one), unless one of them is held (see
 * {@link isHeld}). What was read of the game, sent with each, is kept as `scannedGame` with the game's ink colors,
 * unless nothing was read of it. The reads are kept for the match on air, the game being the one the stream shows,
 * except for a start that puts the featured match on air. Signals of a game older than the last one started are stale
 * and change nothing, and an end seen too long ago (see `BROADCAST_GAME_END_MAX_AGE_MS`) no longer cuts. `null` when
 * nothing changes.
 */
export function applyGameSignal<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	{
		signal,
		liveResults,
		onAirResults = liveResults,
		now,
	}: {
		signal: BroadcastGameSignal;
		/** The featured match and how many of its results are reported, `null` without one. */
		liveResults: LiveResults | null;
		/**
		 * The match on air (see {@link onAirMatchId}) and how many of its results are reported, `null` without one.
		 * `liveResults` when left out, on air showing the featured match.
		 */
		onAirResults?: LiveResults | null;
		now: number;
	},
): BroadcastStoredState<Item> | null {
	if (
		signal.gameId !== null &&
		state.scannerGameId !== null &&
		signal.gameId < state.scannerGameId
	) {
		return null;
	}

	const hasMatch = liveResults !== null;
	const isWaitedFor =
		signal.type !== "ink" &&
		(signal.type !== "end" ||
			(signal.trigger === GAME_END_CUT_TRIGGER &&
				signal.ageMs <= BROADCAST_GAME_END_MAX_AGE_MS)) &&
		effectiveAdvance(rules, state.live, state.next) === "game" &&
		gameCue(rules, state.live, state.next) === signal.type &&
		canTake(rules, state, { hasMatch });
	const takesFeaturedMatchOnAir =
		signal.type === "start" &&
		(isWaitedFor || stagedForGameStart(rules, state) !== null);

	const inkKey =
		signal.type !== "end" && signal.inks
			? InkColor.closestPair(signal.inks, state.ink?.key ?? null)
			: null;
	const read = withGameReads(rules, state, {
		inkKey,
		summary: signal.type === "end" ? signal.summary : null,
		liveResults: takesFeaturedMatchOnAir ? liveResults : onAirResults,
	});
	const colored =
		signal.gameId !== null && signal.gameId !== read.scannerGameId
			? { ...read, scannerGameId: signal.gameId }
			: read;

	if (isWaitedFor) {
		return take(rules, colored, { liveResults, now, hasMatch, by: "game" });
	}

	const withGameStaged =
		signal.type === "start" ? stagedForGameStart(rules, colored) : null;
	if (withGameStaged) {
		return take(rules, withGameStaged, {
			liveResults,
			now,
			hasMatch,
			by: "game",
		});
	}

	return colored === state ? null : colored;
}

/**
 * Whether the item waits for a Take whatever happens, mostly as the producer held it (the Hold button): nothing but a
 * Take puts it on air, not even a game starting (see {@link applyGameSignal}).
 */
function isHeld(item: Pick<ProducerState, "advance">) {
	return item.advance === "take";
}

/**
 * The state with the first staged game item next, the items staged ahead of it dropped, for a game starting while a
 * scene shown between games is on air. A game item is staged when none is. `null` when the game starting leaves the
 * scene on air: it isn't shown between games, stays on air until a Take, or an item ahead of the game is held.
 */
function stagedForGameStart<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
): BroadcastStoredState<Item> | null {
	const { live } = state;
	if (
		live.scene === rules.gameScene ||
		rules.staysUntilTake?.(live.scene) ||
		!rules.isBetweenGames?.(live.scene)
	) {
		return null;
	}

	const staged = stagedItems(state);
	const gameIdx = staged.findIndex((item) => item.scene === rules.gameScene);
	const ahead = gameIdx === -1 ? staged : staged.slice(0, gameIdx + 1);
	if (ahead.some(isHeld)) return null;

	if (gameIdx !== -1) return withStaged(state, staged.slice(gameIdx));

	const id = state.lastItemId + 1;
	const game = stagedItem(rules, state, live, { id, scene: rules.gameScene });

	return { ...withStaged(state, [game]), lastItemId: id };
}

/**
 * Puts the featured match's results up to `liveResults.count` on air, e.g. a game reported late. While the game is on
 * air, what the scanner read of it (its ink, and what was read of it as its HUD went away) is of the game after these
 * results: it is moved along with them, so the game keeps its colors.
 */
export function showResults<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	liveResults: LiveResults,
): BroadcastStoredState<Item> {
	const onAirCount =
		state.live.scene === rules.gameScene &&
		state.liveResults?.matchId === liveResults.matchId
			? state.liveResults.count
			: null;
	const rekeyed = <Read extends { matchId: number; resultCount: number }>(
		read: Read | null,
	) =>
		read &&
		read.matchId === liveResults.matchId &&
		read.resultCount === onAirCount
			? { ...read, resultCount: liveResults.count }
			: read;

	return {
		...state,
		liveResults,
		ink: rekeyed(state.ink),
		scannedGame: rekeyed(state.scannedGame),
	};
}

/**
 * The state with the ink and what was read of the game kept for the featured match, if any. They are of the game on
 * air, i.e. the game after the results it went on air with, else of the game after the results reported.
 */
function withGameReads<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	{
		inkKey,
		summary,
		liveResults,
	}: {
		inkKey: BroadcastInkColorKey | null;
		summary: BroadcastGameSummary | null;
		liveResults: LiveResults | null;
	},
): BroadcastStoredState<Item> {
	const read = summary && !isNothingRead(summary) ? summary : null;
	if (!liveResults || (!inkKey && !read)) return state;

	const { matchId } = liveResults;
	const resultCount =
		state.live.scene === rules.gameScene &&
		state.liveResults?.matchId === matchId
			? state.liveResults.count
			: liveResults.count;
	const gameInk =
		state.ink?.matchId === matchId && state.ink.resultCount === resultCount
			? { key: state.ink.key }
			: null;

	return {
		...state,
		...(inkKey
			? {
					ink: {
						key: inkKey,
						matchId,
						resultCount,
					},
				}
			: {}),
		...(read
			? { scannedGame: { ...read, matchId, resultCount, ink: gameInk } }
			: {}),
	};
}

/** A game the scanner read neither the map nor any player of, e.g. its scan started late: nothing to show of it. */
function isNothingRead(summary: BroadcastGameSummary) {
	return (
		summary.mode === null &&
		summary.stageId === null &&
		summary.teams.every((team) => team.players.length === 0)
	);
}

/** The staged items in the order they go on air: `next` then the queue. */
export function stagedItems<Item extends ProducerState>(
	state: BroadcastStoredState<Item>,
) {
	return [state.next, ...state.queue];
}

/**
 * Changes a staged item, `null` when it is not staged anymore (e.g. a Take put it on air). Picking another scene
 * gives the item the duration last given to that scene (else it runs until a Take, see
 * `BroadcastStoredState.sceneDurations`) and that scene's default advance, unless the item is held (it keeps waiting
 * for a Take). A duration given is remembered for the item's scene. An advance given is the producer's pick (see
 * `ProducerState.isAdvancePicked`).
 */
export function editItem<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	itemId: number,
	patch: ItemPatch<Item>,
) {
	const staged = stagedItems(state);
	const edited = staged.find((item) => item.id === itemId);
	if (!edited) return null;

	const scene = patch.scene ?? edited.scene;
	const withDurations =
		patch.durationMs !== undefined && scene !== rules.gameScene
			? {
					...state,
					sceneDurations: R.omitBy(
						{ ...state.sceneDurations, [scene]: patch.durationMs },
						R.isNullish,
					) as unknown as BroadcastStoredState<Item>["sceneDurations"],
				}
			: state;

	return withStaged(
		withDurations,
		staged.map((item, idx) => {
			if (item.id !== itemId) return item;

			const isSceneChanged =
				patch.scene !== undefined && patch.scene !== item.scene;
			const before = idx === 0 ? state.live : staged[idx - 1]!;

			return {
				...item,
				...(isSceneChanged && patch.scene
					? {
							durationMs: rememberedDuration(rules, state, patch.scene),
							...(isHeld(item)
								? {}
								: {
										advance: defaultAdvance(rules, before, {
											scene: patch.scene,
										}),
										isAdvancePicked: false,
									}),
						}
					: {}),
				...patch,
				...(patch.advance !== undefined ? { isAdvancePicked: true } : {}),
			};
		}),
	);
}

/**
 * Queues the scene that logically follows the last staged item (see `Rules.sceneWithoutMatch`), with that item's
 * settings. The new item's id is `lastItemId + 1` of the state given.
 */
export function enqueue<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	{ hasMatch }: { hasMatch: boolean },
): BroadcastStoredState<Item> {
	const staged = stagedItems(state);
	const id = state.lastItemId + 1;

	return {
		...withStaged(state, [
			...staged,
			followingItem(rules, state, staged.at(-1)!, { id, hasMatch }),
		]),
		lastItemId: id,
	};
}

/**
 * Takes an item out of the staged ones, the first queued one getting staged when it was `next`. `null` when it is not
 * staged anymore or is the only one, there always being something staged.
 */
export function removeItem<Item extends ProducerState>(
	state: BroadcastStoredState<Item>,
	itemId: number,
) {
	const staged = stagedItems(state);
	const remaining = staged.filter((item) => item.id !== itemId);
	if (remaining.length === staged.length || remaining.length === 0) {
		return null;
	}

	return withStaged(state, remaining);
}

/** Moves a staged item to `toIndex` of the staged items (`0` = next), `null` when it is not staged anymore, already there or the index is out of range. */
export function moveItem<Item extends ProducerState>(
	state: BroadcastStoredState<Item>,
	itemId: number,
	toIndex: number,
) {
	const staged = stagedItems(state);
	const from = staged.findIndex((item) => item.id === itemId);
	if (from === -1 || from === toIndex || toIndex >= staged.length) return null;

	const remaining = staged.filter((item) => item.id !== itemId);

	return withStaged(state, [
		...remaining.slice(0, toIndex),
		staged[from],
		...remaining.slice(toIndex),
	]);
}

function withStaged<Item extends ProducerState>(
	state: BroadcastStoredState<Item>,
	[next, ...queue]: Item[],
): BroadcastStoredState<Item> {
	return { ...state, next, queue };
}

/**
 * The item staged after `item`: the scene that logically follows it, or `Rules.sceneWithoutMatch` in place of one
 * needing a match without one. In place of the scene after the game it waits for a Take: a game ending without a
 * match puts nothing on air by itself.
 */
function followingItem<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	item: Item,
	{ id, hasMatch }: { id: number; hasMatch: boolean },
): Item {
	const after: Item["scene"] = rules.sceneAfter[item.scene as Item["scene"]];
	const isWithoutMatch =
		!hasMatch &&
		rules.sceneWithoutMatch !== undefined &&
		rules.needsMatch?.({ ...item, scene: after }) === true;
	const staged = stagedItem(rules, state, item, {
		id,
		scene: isWithoutMatch ? rules.sceneWithoutMatch! : after,
	});

	return isWithoutMatch && item.scene === rules.gameScene
		? { ...staged, advance: "take" }
		: staged;
}

/** A new item of the scene staged after `before`, with the settings of `before` that carry over. */
function stagedItem<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	before: Item,
	{ id, scene }: { id: number; scene: Item["scene"] },
): Item {
	const followed = rules.followedBy ? rules.followedBy(before) : before;

	return {
		...followed,
		id,
		scene,
		durationMs: rememberedDuration(rules, state, scene),
		advance: defaultAdvance(rules, before, { scene }),
		isAdvancePicked: false,
	};
}

function rememberedDuration<Item extends ProducerState>(
	rules: Rules<Item>,
	state: BroadcastStoredState<Item>,
	scene: Item["scene"],
) {
	if (scene === rules.gameScene) return null;

	return state.sceneDurations[scene] ?? null;
}

function defaultAdvance<Item extends ProducerState>(
	rules: Rules<Item>,
	before: Pick<Item, "scene">,
	item: Pick<Item, "scene">,
): BroadcastAdvance {
	return gameCue(rules, before, item) ? "game" : "timer";
}
