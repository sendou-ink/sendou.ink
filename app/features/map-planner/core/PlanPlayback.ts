/**
 * Which tab of a plan played back is shown, e.g. of a saved note on the match page: the tabs one
 * after another, each for a while and round again, until one is held to be looked at. Time only
 * passes while the plan is on screen. Framework-free.
 */

/**
 * How long a tab is shown before the next one, its switch included.
 * @internal
 */
export const TAB_SHOWN_MS = 3500;

/** What a playback shows now. A new object on every change. */
interface PlanPlaybackState {
	/** The tab shown, from 0. */
	tabIndex: number;
	/** `false` while a tab is held. */
	isPlaying: boolean;
	/** Playing and on screen: the tab shown gives way to the next one after {@link TAB_SHOWN_MS}. */
	isRunning: boolean;
}

/** See {@link create}. */
export interface PlanPlayback {
	getState: () => PlanPlaybackState;
	/** Calls `listener` after every change, returns the unsubscribe function. */
	subscribe: (listener: () => void) => () => void;
	/** Shows the tab and stays on it. */
	hold: (tabIndex: number) => void;
	/** Goes on from the tab shown, which gets its whole while again. */
	play: () => void;
	/** Tells whether the plan can be seen. Off screen the playback waits, with no timer left running. */
	setOnScreen: (isOnScreen: boolean) => void;
}

/** A playback of a plan of `tabCount` tabs, playing from the first one. A plan of one tab has nothing to play. */
export function create({ tabCount }: { tabCount: number }): PlanPlayback {
	let state: PlanPlaybackState = {
		tabIndex: 0,
		isPlaying: tabCount > 1,
		isRunning: false,
	};
	let isOnScreen = false;
	let timer: ReturnType<typeof setTimeout> | null = null;
	const listeners = new Set<() => void>();

	const update = (changes: Partial<Omit<PlanPlaybackState, "isRunning">>) => {
		const next = { ...state, ...changes };
		next.isRunning = next.isPlaying && isOnScreen;

		if (timer) clearTimeout(timer);
		timer = next.isRunning ? setTimeout(showNext, TAB_SHOWN_MS) : null;

		const hasChanged =
			next.tabIndex !== state.tabIndex ||
			next.isPlaying !== state.isPlaying ||
			next.isRunning !== state.isRunning;
		if (!hasChanged) return;

		state = next;
		for (const listener of listeners) {
			listener();
		}
	};

	const showNext = () => update({ tabIndex: (state.tabIndex + 1) % tabCount });

	return {
		getState: () => state,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		hold: (tabIndex) => {
			if (tabIndex < 0 || tabIndex >= tabCount) return;

			update({ tabIndex, isPlaying: false });
		},
		play: () => update({ isPlaying: tabCount > 1 }),
		setOnScreen: (onScreen) => {
			if (onScreen === isOnScreen) return;

			isOnScreen = onScreen;
			update({});
		},
	};
}
