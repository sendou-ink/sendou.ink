import { useBeforeLeave, useIsRouting } from "@solidjs/router";
import { onSettled } from "solid-js";

/**
 * Navigates with a document load once a chunk couldn't be loaded, as a deploy removed the previous build's or the
 * network dropped: right away when it was the page being navigated to, on the next navigation otherwise.
 */
export function useDocumentLoadOnMissingChunk() {
	const isRouting = useIsRouting();
	let loadDocument: (() => void) | null = null;
	let isChunkMissing = false;

	useBeforeLeave((event) => {
		if (event.defaultPrevented) return;

		const { to } = event;
		if (typeof to !== "string") {
			// a history step is asked about on `popstate`, when the browser is already at its URL
			loadDocument = () => window.location.reload();
			return;
		}

		loadDocument = () => window.location.assign(to);
		if (!isChunkMissing) return;

		event.preventDefault();
		loadDocument();
	});

	onSettled(() => {
		const handlePreloadError = () => {
			isChunkMissing = true;
			if (isRouting()) loadDocument?.();
		};

		window.addEventListener("vite:preloadError", handlePreloadError);
		return () =>
			window.removeEventListener("vite:preloadError", handlePreloadError);
	});
}
