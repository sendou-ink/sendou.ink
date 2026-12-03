import { BROADCAST_INK_COLORS } from "./broadcast-constants";
import type {
	BroadcastInk,
	BroadcastMatch,
	BroadcastState,
	BroadcastStoredState,
	BroadcastTeam,
	BroadcastView,
} from "./broadcast-types";

/**
 * Classes of a component's look and layout stylesheets (`X.module.css` and `X.layout.module.css`) together, each
 * class name both modules' classes of it.
 */
export function combineStyles(
	...modules: CSSModuleClasses[]
): Record<string, string> {
	const combined: Record<string, string> = {};
	for (const module of modules) {
		for (const [name, className] of Object.entries(module)) {
			combined[name] = combined[name]
				? `${combined[name]} ${className}`
				: className;
		}
	}

	return combined;
}

const liveViewStates = new WeakMap<object, object>();

/**
 * The state as the view shows it: on live the match on air in place of the featured one while they differ (see
 * `BroadcastState.onAirMatch`), so the scenes read the view's match as `match`. The same object for the same state.
 */
export function viewState<
	State extends Pick<BroadcastState, "match" | "swapSides" | "onAirMatch">,
>(state: State, view: BroadcastView): State {
	const onAir = state.onAirMatch;
	if (view === "next" || !onAir) return state;

	const cached = liveViewStates.get(state);
	if (cached) return cached as State;

	const live: State = {
		...state,
		match: onAir.match,
		swapSides: onAir.swapSides,
		onAirMatch: null,
	};
	liveViewStates.set(state, live);

	return live;
}

/** One of the featured match's teams as it stands in the set, see {@link matchSides}. */
export interface MatchSide {
	/** `a` on the left, `b` on the right. */
	side: "a" | "b";
	/** In bracket order. */
	index: 0 | 1;
	team: BroadcastTeam | null;
	score: number;
	isWinner: boolean;
	isLoser: boolean;
}

/** The featured match's teams from left to right, with their standing in the set as the view shows it. */
export function matchSides(
	match: BroadcastMatch,
	view: BroadcastView,
	state: Pick<BroadcastStoredState, "swapSides">,
): [MatchSide, MatchSide] {
	const progress = match.progress[view];
	const { winner } = progress;

	const side = (index: 0 | 1): MatchSide => ({
		side: sideOf(index, state),
		index,
		team: match.teams[index],
		score: progress.scores[index],
		isWinner: winner === index,
		isLoser: winner !== null && winner !== index,
	});

	return state.swapSides ? [side(1), side(0)] : [side(0), side(1)];
}

/**
 * Ink colors of the game the view shows, `null` when none were picked for it: picked for an earlier game (its
 * result is on air), another match or not at all.
 */
export function gameInk(
	state: Pick<BroadcastState, "ink" | "match">,
	view: BroadcastView,
): BroadcastInk | null {
	const ink = state.ink;
	if (!ink || ink.matchId !== state.match?.id) return null;

	return ink.resultCount === state.match.progress[view].resultCount
		? ink
		: null;
}

/**
 * Ink colors as the team color variables: the pair's first color, Alpha's, as `a` (the left team's, see
 * `BroadcastStoredState.swapSides`). Text on each color is black or white, whichever reads better. Empty without ink
 * colors, keeping the theme's.
 */
export function inkColorVars(ink: BroadcastInk | null): Record<string, string> {
	const pair = BROADCAST_INK_COLORS.find((color) => color.key === ink?.key);
	if (!pair) return {};

	return {
		"--bc-team-a": pair.a,
		"--bc-team-a-text": readableTextOn(pair.a),
		"--bc-team-b": pair.b,
		"--bc-team-b-text": readableTextOn(pair.b),
	};
}

/** Bracket and round, e.g. "Main bracket · Winners round 2". */
export function roundLabel(
	match: Pick<BroadcastMatch, "bracketName" | "roundName">,
) {
	return [match.bracketName, match.roundName].filter(Boolean).join(" · ");
}

/** E.g. 0:15 for 15 seconds, rounded up to the second. */
export function formatClock(ms: number) {
	const seconds = Math.max(0, Math.ceil(ms / 1000));

	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Custom CSS split into the `@import`s (and `@charset`) it starts with, e.g. web fonts, and the rest. Read off the
 * text, so it costs the overlay no CSS parser.
 */
export function splitLeadingImports(css: string) {
	let index = 0;
	let importsEnd = 0;
	while (index < css.length) {
		const skipped = /^(\s+|\/\*[\s\S]*?\*\/)/.exec(css.slice(index));
		if (skipped) {
			index += skipped[0].length;
			continue;
		}
		if (!/^@(import|charset)\b/i.test(css.slice(index))) break;

		const end = statementEnd(css, index);
		if (end === -1) break;
		index = end + 1;
		importsEnd = index;
	}

	return {
		imports: css.slice(0, importsEnd).trim(),
		rest: css.slice(importsEnd).trim(),
	};
}

/** Index of the `;` ending the statement starting at `start`, not one in a string or `url(...)`. -1 without one. */
function statementEnd(css: string, start: number) {
	let quote: string | null = null;
	let depth = 0;
	for (let i = start; i < css.length; i++) {
		const char = css[i];
		if (quote) {
			if (char === "\\") i++;
			else if (char === quote) quote = null;
		} else if (char === '"' || char === "'") {
			quote = char;
		} else if (char === "(") {
			depth++;
		} else if (char === ")") {
			depth = Math.max(0, depth - 1);
		} else if (char === ";" && depth === 0) {
			return i;
		}
	}

	return -1;
}

function sideOf(
	index: 0 | 1,
	state: Pick<BroadcastStoredState, "swapSides">,
): "a" | "b" {
	return (index === 0) !== state.swapSides ? "a" : "b";
}

const DARK_TEXT = "#15131f";
const LIGHT_TEXT = "#fff";

function readableTextOn(hex: string) {
	const background = relativeLuminance(hex);
	const contrastWithLight = 1.05 / (background + 0.05);
	const contrastWithDark =
		(background + 0.05) / (relativeLuminance(DARK_TEXT) + 0.05);

	return contrastWithDark > contrastWithLight ? DARK_TEXT : LIGHT_TEXT;
}

function relativeLuminance(hex: string) {
	const [r, g, b] = [1, 3, 5].map((start) => {
		const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
		return channel <= 0.04045
			? channel / 12.92
			: ((channel + 0.055) / 1.055) ** 2.4;
	});

	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
