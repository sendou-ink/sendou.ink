// twin-of: vods-feed.ts@503375d19560
/** The saved VoD list every view reads (landing sessions list, a VoD's header), refreshed after saves and deletes. */
import type { Accessor } from "solid-js";
import { useExternalStore } from "~/hooks/useExternalStore";
import { listVods, type VodSummary } from "../store/vods";

const EMPTY: VodSummary[] = [];

let vods: VodSummary[] = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();
let refreshing: Promise<void> | null = null;

export function refreshVods(): Promise<void> {
	refreshing ??= listVods()
		.then((next) => {
			vods = next;
		})
		.catch(() => {})
		.finally(() => {
			refreshing = null;
			loaded = true;
			for (const listener of listeners) listener();
		});
	return refreshing;
}

/** Every saved VoD, newest first; loads on first use. */
export function useVods(): Accessor<VodSummary[]> {
	return useExternalStore(subscribe, getVods, () => EMPTY);
}

function getVods(): VodSummary[] {
	if (!loaded && !refreshing) void refreshVods();
	return vods;
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}
