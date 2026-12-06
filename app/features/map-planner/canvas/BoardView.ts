/**
 * The board the canvas draws: the editor's, except for a moment after a switch between two tabs
 * on the same map, when it is on its way from the tab left to the tab shown, in two steps. First
 * the tokens glide to their new places (matched by slot), still looking as they did on the tab
 * left, and the ink crawls over the map to where the tab shown has it, while the layers fade what
 * can't move (objective state, tokens only one of the tabs has) and glide the tower and the
 * Rainmaker by {@link BoardView.leaving}.
 * Then, in place, the tokens change to their new state (dead,
 * in special, another weapon…), which the token layer lands on them by {@link BoardView.landing}.
 * A step with nothing to show is left out. A view concern only: the editor and the chrome are on
 * the new tab at once. Plain DOM, no Konva or React.
 */
import * as R from "remeda";
import type { PlanDocument, PlanPlayer, Point } from "../core/PlanDocument";
import type { PlanChange, PlanEditor } from "../core/PlanEditor";
import * as PlanInk from "../core/PlanInk";
import * as PlanMap from "../core/PlanMap";

/** How long the tokens glide, and then how long their new state takes to land. */
const MOVE_MS = 360;
const STATE_MS = 260;

/** What a token shows of its player's state, kept from the tab left until the token is in place. */
const TOKEN_STATE_KEYS = [
	"weaponId",
	"status",
	"specialActive",
] as const satisfies Array<keyof PlanPlayer>;

/** What subscribers of a view are told on every change of what to draw. */
interface BoardViewChange {
	document: PlanDocument;
	previous: PlanDocument;
	/** A frame of a tab switch, its last one included: what fades by {@link BoardView.leaving} has to be redrawn. */
	isTabSwitchFrame: boolean;
}

/** See {@link create}. */
export interface BoardView {
	/** The board to draw now. */
	getDocument: () => PlanDocument;
	/** While the tokens glide during a tab switch, the board being left and how far the glide is (0–1, eased). */
	leaving: () => { document: PlanDocument; progress: number } | null;
	/**
	 * At the end of a tab switch, with the tokens in place: the board they came from, whose state
	 * they showed until now, and how far (0–1) their new state is in landing on them.
	 */
	landing: () => { document: PlanDocument; progress: number } | null;
	/** Calls `listener` whenever what to draw changes, returns the unsubscribe function. */
	subscribe: (listener: (change: BoardViewChange) => void) => () => void;
	/** Ends a tab switch under way at once, e.g. when the user goes on working or the plan is exported. */
	settle: () => void;
	destroy: () => void;
}

/** A view of the editor's board. `isAnimated` is asked at every tab switch, e.g. for the user's reduced motion setting. */
export function create({
	editor,
	isAnimated,
}: {
	editor: PlanEditor;
	isAnimated: () => boolean;
}): BoardView {
	let shown = editor.getDocument();
	let transition: {
		from: PlanDocument;
		to: PlanDocument;
		/** The ink grid a share (0–1) of the way from `from`'s to `to`'s. */
		inkAt: (progress: number) => PlanDocument["ink"];
		/** How long each step takes, 0 for one left out. */
		moveMs: number;
		stateMs: number;
		startedAt: number | null;
		step: "move" | "state";
		progress: number;
		frame: number;
	} | null = null;
	const listeners = new Set<(change: BoardViewChange) => void>();

	const show = (document: PlanDocument, isTabSwitchFrame: boolean) => {
		const previous = shown;
		shown = document;
		for (const listener of listeners) {
			listener({ document, previous, isTabSwitchFrame });
		}
	};

	const settle = () => {
		if (!transition) return;

		cancelAnimationFrame(transition.frame);
		transition = null;
		show(editor.getDocument(), true);
	};

	const onFrame = (now: number) => {
		if (!transition) return;

		transition.startedAt ??= now;
		const elapsed = now - transition.startedAt;
		const { moveMs, stateMs } = transition;
		if (elapsed >= moveMs + stateMs) {
			settle();
			return;
		}

		transition.frame = requestAnimationFrame(onFrame);
		if (elapsed < moveMs) {
			transition.progress = easeInOut(elapsed / moveMs);
			show(between(transition), true);
			return;
		}

		transition.step = "state";
		transition.progress = (elapsed - moveMs) / stateMs;
		show(transition.to, true);
	};

	const unsubscribe = editor.subscribe((change) => {
		const wasSwitching = transition !== null;
		if (transition) cancelAnimationFrame(transition.frame);
		if (!isGlide(change) || !isAnimated()) {
			transition = null;
			show(change.document, wasSwitching);
			return;
		}

		// from what is on screen, so a switch during a switch doesn't jump
		const from = shown;
		const to = change.document;
		const moveMs = hasMove(from, to) ? MOVE_MS : 0;
		transition = {
			from,
			to,
			inkAt: PlanInk.crawl(from.ink, to.ink),
			moveMs,
			stateMs: hasStateChange(from, to) ? STATE_MS : 0,
			startedAt: null,
			step: moveMs > 0 ? "move" : "state",
			progress: 0,
			frame: requestAnimationFrame(onFrame),
		};
		show(moveMs > 0 ? between(transition) : to, true);
	});

	return {
		getDocument: () => shown,
		leaving: () =>
			transition?.step === "move"
				? { document: transition.from, progress: transition.progress }
				: null,
		landing: () =>
			transition?.step === "state"
				? { document: transition.from, progress: transition.progress }
				: null,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		settle,
		destroy: () => {
			unsubscribe();
			if (transition) cancelAnimationFrame(transition.frame);
			transition = null;
			listeners.clear();
		},
	};
}

/** Whether the change shows another tab on the same map, be it picked, added or brought back by undo. */
function isGlide({ switchedTab, document, previous }: PlanChange) {
	return (
		switchedTab && PlanMap.keyOfPlan(document) === PlanMap.keyOfPlan(previous)
	);
}

/** Whether anything glides or fades from one board to the other: a token moving, coming or going, ink or objective state. */
function hasMove(from: PlanDocument, to: PlanDocument) {
	return (
		to.slots.some(
			(_, slot) =>
				!R.isDeepEqual(tokenPosition(from, slot), tokenPosition(to, slot)),
		) ||
		!R.isDeepEqual(from.ink, to.ink) ||
		!R.isDeepEqual(from.objective, to.objective) ||
		!R.isDeepEqual(from.teams, to.teams)
	);
}

/** Whether a token both boards have on the map shows another state on `to`. */
function hasStateChange(from: PlanDocument, to: PlanDocument) {
	return to.slots.some((player, slot) => {
		const previous = from.slots[slot];

		return (
			player &&
			previous &&
			tokenPosition(from, slot) &&
			tokenPosition(to, slot) &&
			TOKEN_STATE_KEYS.some((key) => player[key] !== previous[key])
		);
	});
}

/**
 * The board of `to` with the tokens both boards have on the map on their way from where `from`
 * has them, still in the state `from` has them in, and the ink as far on its way.
 */
function between({
	from,
	to,
	inkAt,
	progress,
}: {
	from: PlanDocument;
	to: PlanDocument;
	inkAt: (progress: number) => PlanDocument["ink"];
	progress: number;
}): PlanDocument {
	return {
		...to,
		ink: inkAt(progress),
		slots: to.slots.map((player, slot) => {
			const previous = from.slots[slot];
			const start = tokenPosition(from, slot);
			const end = tokenPosition(to, slot);
			if (!player || !previous || !start || !end) return player;

			return {
				...player,
				...R.pick(previous, TOKEN_STATE_KEYS),
				position: [
					start[0] + (end[0] - start[0]) * progress,
					start[1] + (end[1] - start[1]) * progress,
				],
			};
		}),
	};
}

function tokenPosition(document: PlanDocument, slot: number): Point | null {
	const player = document.slots[slot];

	return player && !player.hidden ? player.position : null;
}

function easeInOut(t: number) {
	return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}
