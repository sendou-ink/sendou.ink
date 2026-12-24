import { useBeforeLeave, useIsRouting } from "@solidjs/router";
import { onSettled } from "solid-js";

/**
 * Navigates with a document load once a chunk couldn't be loaded, as a deploy removed the previous build's or the
 * network dropped: right away when it was the page being navigated to, on the next navigation otherwise.
 */
export function useDocumentLoadOnMissingChunk() {
	const isRouting = useIsRouting();
	let target: string | null = null;
	let isChunkMissing = false;

	useBeforeLeave((event) => {
		if (event.defaultPrevented || typeof event.to !== "string") return;

		target = event.to;
		if (!isChunkMissing) return;

		event.preventDefault();
		window.location.assign(target);
	});

	onSettled(() => {
		const handlePreloadError = () => {
			isChunkMissing = true;
			if (isRouting() && target) window.location.assign(target);
		};

		window.addEventListener("vite:preloadError", handlePreloadError);
		return () =>
			window.removeEventListener("vite:preloadError", handlePreloadError);
	});
}
