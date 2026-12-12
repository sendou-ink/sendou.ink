import * as React from "react";
import { useLocation, useNavigation } from "react-router";
import * as NavigationProgress from "./navigation-progress";

/**
 * The page a nav menu's item was picked for, while it loads: the item shows a spinner in place of
 * the site-wide loading bar, and the menu stays open until the page is shown (`onShown`).
 */
export function usePendingNavigation({
	onShown,
}: {
	onShown?: () => void;
} = {}) {
	const [pendingKey, setPendingKey] = React.useState<string | null>(null);

	const location = useLocation();
	const isNavigating = useNavigation().state !== "idle";
	const [prevLocationKey, setPrevLocationKey] = React.useState(location.key);
	const [wasNavigating, setWasNavigating] = React.useState(isNavigating);
	if (location.key !== prevLocationKey) {
		setPrevLocationKey(location.key);
		if (pendingKey !== null) {
			setPendingKey(null);
			onShown?.();
		}
	} else if (wasNavigating && !isNavigating && pendingKey !== null) {
		// the navigation was cancelled without leaving the page
		setPendingKey(null);
	}
	if (isNavigating !== wasNavigating) {
		setWasNavigating(isNavigating);
	}

	/** Call from the item's click handler, returns whether it started. A modifier click opens the page in a new tab, so it is left alone. */
	const start = (event: React.MouseEvent, key: string) => {
		if (
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		) {
			return false;
		}

		setPendingKey(key);
		NavigationProgress.claim();
		return true;
	};

	/** The menu closed before the page was shown: the loading bar takes over. */
	const cancel = () => {
		if (pendingKey === null) return;

		setPendingKey(null);
		NavigationProgress.release();
	};

	return { pendingKey, start, cancel };
}
