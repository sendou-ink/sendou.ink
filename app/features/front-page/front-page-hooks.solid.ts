// twin-of: front-page-hooks.ts@c40d1a950023
import { useLoaderData } from "~/glue/matches";
import type { FrontPageLoaderData, loader } from "./loaders/index.server";

/** The front page loader data of the regular front page, the one shown when the feed isn't. */
export function useFrontPageData() {
	return useLoaderData<typeof loader>() as FrontPageLoaderData;
}
