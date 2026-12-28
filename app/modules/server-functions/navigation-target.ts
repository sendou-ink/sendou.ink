/**
 * The page server function calls are made for: the one being navigated to while the root queries are read for it,
 * the current one otherwise. `page-path.ts` sends it along with every call.
 */

let navigationTarget: string | null = null;

/** Runs `load`, which starts server function calls synchronously, on behalf of the page at `pagePath`. */
export function loadForPage<T>(pagePath: string, load: () => T): T {
	const previous = navigationTarget;
	navigationTarget = pagePath;
	try {
		return load();
	} finally {
		navigationTarget = previous;
	}
}

/** Browser only. */
export function currentPagePath() {
	return (
		navigationTarget ?? `${window.location.pathname}${window.location.search}`
	);
}
