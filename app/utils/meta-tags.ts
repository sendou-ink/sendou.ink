import type { HeadTag } from "@solidjs/web";
import { truncateBySentence } from "./strings";
import {
	DEFAULT_OG_IMAGE,
	type OgImagePage,
	ogImageUrl,
	SENDOU_INK_BASE_URL,
} from "./urls";

/** What {@link metaTags} builds a page's tags from. */
export interface MetaTagsArgs {
	/** Browser tab title, appended with "| sendou.ink" */
	title: string;
	/** Title for link previews and search results, defaults to `title` */
	ogTitle?: string;
	/** Truncated past 300 characters */
	description?: string;
	location: { pathname: string };
	/** overrides location pathname */
	url?: string;
	image?: OpenGraphImage;
}

interface OpenGraphImage {
	/** absolute */
	url: string;
	dimensions?: {
		width: number;
		height: number;
	};
}

const OG_IMAGE_DIMENSIONS = { width: 1200, height: 630 };

/** Wide enough that link previews show the image as a big card rather than a thumbnail. */
const LARGE_IMAGE_MIN_WIDTH = 600;

/** OG image of one of the site's own pages, see the `/admin/og-images` page. */
export function ogPageImage(page: OgImagePage): OpenGraphImage {
	return { url: ogImageUrl(page), dimensions: OG_IMAGE_DIMENSIONS };
}

export function metaTitle(
	args: Pick<MetaTagsArgs, "title" | "ogTitle">,
): HeadTag[] {
	const title =
		args.title === "sendou.ink" ? args.title : `${args.title} | sendou.ink`;

	return [
		{ tag: "title", props: { children: title } },
		propertyTag("og:title", args.ogTitle ?? args.title),
	];
}

export function metaTags(args: MetaTagsArgs): HeadTag[] {
	const image = args.image ?? {
		url: DEFAULT_OG_IMAGE,
		dimensions: OG_IMAGE_DIMENSIONS,
	};

	const description = args.description
		? truncateBySentence(args.description, 300)
		: null;

	return [
		...metaTitle(args),
		...(description
			? [
					nameTag("description", description),
					propertyTag("og:description", description),
				]
			: []),
		propertyTag("og:site_name", "sendou.ink"),
		propertyTag("og:type", "website"),
		propertyTag(
			"og:url",
			`${SENDOU_INK_BASE_URL}${args.url ?? args.location.pathname}`,
		),
		propertyTag("og:image", image.url),
		nameTag(
			"twitter:card",
			isLargeImage(image) ? "summary_large_image" : "summary",
		),
		...(image.dimensions
			? [
					propertyTag("og:image:width", String(image.dimensions.width)),
					propertyTag("og:image:height", String(image.dimensions.height)),
				]
			: []),
	];
}

function nameTag(name: string, content: string): HeadTag {
	return { tag: "meta", props: { name, content } };
}

function propertyTag(property: string, content: string): HeadTag {
	return { tag: "meta", props: { property, content } };
}

function isLargeImage(image: OpenGraphImage) {
	if (!image.dimensions) return true;

	return image.dimensions.width >= LARGE_IMAGE_MIN_WIDTH;
}
