import { type Accessor, createSignal } from "solid-js";
import { parseWithTemporal } from "~/utils/temporal-json";

/**
 * Keeps an app shell resource route's JSON fresh outside the router: an in-flight query is folded
 * into a starting navigation and must settle first, so it would hold up every page change it overlaps.
 * Only a landed response renders; whether a fetch is in flight is read on demand via `isLoading()`.
 * `data` is an accessor, `undefined` until the first response lands.
 */
export function useBackgroundResource<T>(url: string): {
	data: Accessor<T | undefined>;
	isLoading: () => boolean;
	refresh: () => Promise<void>;
} {
	const [data, setData] = createSignal<T | undefined>(undefined);
	let inFlight = false;
	let latestRequest = 0;

	const refresh = async () => {
		const requestId = ++latestRequest;
		inFlight = true;

		const result = await fetchJson(url);
		// a newer refresh already started, its response is the fresher one
		if (requestId !== latestRequest) return;

		inFlight = false;
		// a background refresh failing just leaves the last data in place
		if (result) setData(() => result.json as T);
	};

	const isLoading = () => inFlight;

	return { data, isLoading, refresh };
}

async function fetchJson(url: string): Promise<{ json: unknown } | null> {
	try {
		const response = await fetch(url);
		if (!response.ok) return null;

		return { json: parseWithTemporal(await response.text()) };
	} catch {
		return null;
	}
}
