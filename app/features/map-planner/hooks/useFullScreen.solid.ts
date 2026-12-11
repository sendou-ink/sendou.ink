// twin-of: useFullScreen.ts@3ae6bbacb072
import { onSettled } from "solid-js";
import { useExternalStore } from "~/hooks/useExternalStore";
import { logger } from "~/utils/logger";

/**
 * Full screen through the Fullscreen API, left when the planner goes away. It is the whole page
 * that goes full screen (the planner already covers it), so everything drawn over the planner
 * outside of it, like the token dragged from the weapon picker, stays visible.
 * `isSupported` is `false` where the API is missing, e.g. on iPhones. `isFullScreen` is an accessor.
 */
export function useFullScreen() {
	const isFullScreen = useExternalStore(
		subscribe,
		() => document.fullscreenElement !== null,
		() => false,
	);

	onSettled(() => () => {
		if (document.fullscreenElement) exit();
	});

	return {
		isSupported: typeof document !== "undefined" && document.fullscreenEnabled,
		isFullScreen,
		toggle: () => {
			if (document.fullscreenElement) {
				exit();
				return;
			}

			document.documentElement.requestFullscreen().catch((error) => {
				logger.error("Failed to enter full screen", error);
			});
		},
	};
}

function subscribe(listener: () => void) {
	document.addEventListener("fullscreenchange", listener);
	return () => document.removeEventListener("fullscreenchange", listener);
}

function exit() {
	document.exitFullscreen().catch((error) => {
		logger.error("Failed to exit full screen", error);
	});
}
