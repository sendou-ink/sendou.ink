import { createSignal } from "solid-js";
import { getDev } from "./core/dev-api";

/**
 * What a toolbar app shows of a dev tools route, read with a plain request so the page's own data stays out of it.
 * `data` is `undefined` until the first read lands and `null` when that failed, a later failed read keeps what is shown.
 */
export function useDevData<T>() {
	const [data, setData] = createSignal<T | null>();
	let latestReadId = 0;

	const load = async (url: string) => {
		const readId = ++latestReadId;
		const loaded = await getDev<T>(url);
		if (readId !== latestReadId) return;

		setData((shown) => loaded ?? shown ?? null);
	};

	return { data, load };
}
