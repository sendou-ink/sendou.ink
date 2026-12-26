const MAX_WAIT_FRAMES = 300;

/**
 * Runs `run` once `element` is in the document: right away when it already is, otherwise on the first animation frame
 * it is. A page that a navigation renders runs its effects before it is swapped in, when its elements have no layout
 * to measure, scroll or focus yet. Returns the effect's cleanup: it cancels a run still waiting, or runs the cleanup
 * `run` returned.
 */
export function whenAttached(
	element: () => Element | null | undefined,
	run: (() => void) | (() => () => void),
) {
	let cleanup: (() => void) | undefined;
	let frame = 0;
	let framesWaited = 0;

	const runIfAttached = () => {
		if (!element()?.isConnected) return false;

		const returned = run();
		if (typeof returned === "function") cleanup = returned;
		return true;
	};
	const waitForAttach = () => {
		if (runIfAttached()) return;
		if (++framesWaited < MAX_WAIT_FRAMES) {
			frame = requestAnimationFrame(waitForAttach);
		}
	};

	if (!runIfAttached()) frame = requestAnimationFrame(waitForAttach);

	return () => {
		cancelAnimationFrame(frame);
		cleanup?.();
	};
}
