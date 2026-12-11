// twin-of: vod-data.ts@c6f5e34f1b93
/**
 * A saved scan's events off the store and the match builds of a file's events,
 * shared by the views that open a scanned file (`view=vod`, `view=coach`).
 */
import { type Accessor, createEffect, createSignal } from "solid-js";
import { type BuiltMatch, buildScannerMatches } from "../core/match-builder";
import {
	loadVod,
	loadVodEvents,
	loadVodMinimaps,
	type VodSummary,
} from "../store/vods";
import type { ScanEvent } from "./session-data";

/**
 * Builds keyed by the events array: views re-render for reasons other than new
 * events (clips), and reusing the same `BuiltMatch` objects lets
 * the unchanged cards skip rendering.
 */
const builtCache = new WeakMap<readonly ScanEvent[], BuiltMatch<ScanEvent>[]>();

type StoredVod =
	| { state: "loading" }
	| { state: "missing" }
	| {
			state: "ready";
			events: ScanEvent[];
	  };

/** Loads a saved VoD's events; `missing` when no VoD of `name` is saved. */
export function useStoredVod(name: Accessor<string>): Accessor<StoredVod> {
	const [loaded, setLoaded] = createSignal<{
		name: string;
		summary: VodSummary | undefined;
		events: ScanEvent[];
	} | null>(null);

	// the store is outside Solid: read it when the name changes
	createEffect(name, (currentName) => {
		let stale = false;
		void Promise.all([loadVod(currentName), loadVodEvents(currentName)]).then(
			([summary, events]) => {
				if (!stale) setLoaded({ name: currentName, summary, events });
			},
		);
		return () => {
			stale = true;
		};
	});

	return () => {
		const current = loaded();
		if (!current || current.name !== name()) return { state: "loading" };
		if (!current.summary) return { state: "missing" };
		return { state: "ready", events: current.events };
	};
}

/** A saved map-open frame, loaded as an object URL. */
export interface VodMinimapUrl {
	/** seconds into the VoD */
	t: number;
	url: string;
	image: Blob;
}

/** A saved VoD's minimaps, chronological; their URLs are released when the name changes or the view goes away. */
export function useVodMinimaps(
	name: Accessor<string>,
): Accessor<VodMinimapUrl[]> {
	const [loaded, setLoaded] = createSignal<{
		name: string;
		minimaps: VodMinimapUrl[];
	} | null>(null);

	// the store is outside Solid, and object URLs a resource kept until released
	createEffect(name, (currentName) => {
		let stale = false;
		let urls: string[] = [];
		void loadVodMinimaps(currentName).then((minimaps) => {
			if (stale) return;
			const withUrls = minimaps.map((minimap) => ({
				...minimap,
				url: URL.createObjectURL(minimap.image),
			}));
			urls = withUrls.map((minimap) => minimap.url);
			setLoaded({ name: currentName, minimaps: withUrls });
		});
		return () => {
			stale = true;
			for (const url of urls) URL.revokeObjectURL(url);
		};
	});

	return () => {
		const current = loaded();
		return current?.name === name() ? current.minimaps : [];
	};
}

/** `events` built into matches, the same objects for the same array. */
export function cachedBuild(
	events: readonly ScanEvent[],
): BuiltMatch<ScanEvent>[] {
	const cached = builtCache.get(events);
	if (cached) return cached;
	const built = buildScannerMatches(events);
	builtCache.set(events, built);
	return built;
}
