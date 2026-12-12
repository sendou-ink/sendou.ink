import { query } from "@solidjs/router";
import * as rootRemote from "../root.remote";
import { registerLoaderQuery } from "./page-path.solid";
import type { RemoteLoaderInput } from "./types";

/** The root loader's data: user, theme, locale, layout data. */
export const rootQuery = query(rootRemote.load, "root");
registerLoaderQuery(rootRemote.load, rootQuery.key);

const ROOT_SEARCH_PARAMS = ["lng", "gameLng"];

/** Root data only depends on the language picked via search params, everything else comes from cookies. */
export function rootInput(search: string): RemoteLoaderInput {
	const all = new URLSearchParams(search);
	const picked = new URLSearchParams();
	for (const key of ROOT_SEARCH_PARAMS) {
		const value = all.get(key);
		if (value) picked.set(key, value);
	}
	const asString = picked.toString();

	return { params: {}, pathname: "/", search: asString ? `?${asString}` : "" };
}
