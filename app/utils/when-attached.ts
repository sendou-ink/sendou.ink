const MAX_WAIT_FRAMES = 300;

/**
 * Runs `run` once `element` is in the document: right away when it already is, otherwise on the first animation frame
 * it is. A page that a navigation renders runs its effects before it is swapped in, when its elements have no layout
 * to measure or scroll yet. Returns a function cancelling a run still waiting, for the effect's cleanup.
 */
export function whenAttached(
	element: () => Element | null | undefined,
	run: () => void,
) {
	if (element()?.isConnected) {
		run();
		return () => {};
	}

	let frame = 0;
	let framesWaited = 0;
	const check = () => {
		if (element()?.isConnected) {
			run();
			return;
		}
		if (++framesWaited < MAX_WAIT_FRAMES) frame = requestAnimationFrame(check);
	};
	frame = requestAnimationFrame(check);

	return () => cancelAnimationFrame(frame);
}
