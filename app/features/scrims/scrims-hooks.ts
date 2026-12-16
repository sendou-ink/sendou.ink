import { type Accessor, createContext, useContext } from "solid-js";
import type {
	ScrimMapByMapData,
	ScrimMatchData,
} from "./api/scrim-match-queries";
import type { ScrimPostsData } from "./api/scrim-post-queries";

/** The scrims page's posts (`queries.scrimPosts`), for the cards and dialogs listing them. */
export const ScrimPostsContext = createContext<Accessor<ScrimPostsData>>();

/** The scrim of the scrim match page (`queries.scrimMatch`), for the page's tabs and banner. */
export const ScrimMatchContext = createContext<Accessor<ScrimMatchData>>();

/** The maps of the scrim match page (`queries.scrimMapByMap`), for the page's tabs and banner. */
export const ScrimMapByMapContext =
	createContext<Accessor<ScrimMapByMapData>>();

/** The posts of the scrims page, an accessor. */
export function useScrimPosts() {
	return useContext(ScrimPostsContext);
}

/** The scrim of the scrim match page, an accessor. */
export function useScrimMatch() {
	return useContext(ScrimMatchContext);
}

/** The maps of the scrim of the scrim match page, an accessor. */
export function useScrimMapByMap() {
	return useContext(ScrimMapByMapContext);
}
