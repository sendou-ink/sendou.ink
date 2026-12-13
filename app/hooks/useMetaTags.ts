import { useLocation } from "@solidjs/router";
import { useHead } from "@solidjs/web";
import { type MetaTagsArgs, metaTags, metaTagsToHeadTags } from "~/utils/remix";

/**
 * The page's title and meta tags (description, Open Graph, Twitter card) of {@link metaTags}, following
 * `args`, for the current location. They go through Solid's head registry: a title or meta tag of the same
 * `name`/`property` set by a component mounted later wins, so a page's own tags override the root's.
 */
export function useMetaTags(args: () => Omit<MetaTagsArgs, "location">) {
	const location = useLocation();

	useHead(() =>
		metaTagsToHeadTags(
			metaTags({ ...args(), location: { pathname: location.pathname } }),
		),
	);
}
