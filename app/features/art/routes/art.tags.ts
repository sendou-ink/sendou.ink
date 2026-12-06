import type { SerializeFrom } from "~/utils/remix";
import * as ArtCache from "../core/ArtCache.server";

export type ArtTagsLoaderData = SerializeFrom<typeof loader>;

export const loader = async () => {
	return { tags: await ArtCache.allTags() };
};
