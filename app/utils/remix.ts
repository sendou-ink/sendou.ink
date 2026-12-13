import type { HeadTag } from "@solidjs/web";
import type {
	DataWithResponseInit,
	ShouldRevalidateFunctionArgs,
} from "./http";
import { truncateBySentence } from "./strings";
import {
	DEFAULT_OG_IMAGE,
	type OgImagePage,
	ogImageUrl,
	SENDOU_INK_BASE_URL,
} from "./urls";

// xxx: rename file

export function isRevalidation(args: ShouldRevalidateFunctionArgs) {
	return (
		args.defaultShouldRevalidate &&
		args.nextUrl.href === args.currentUrl.href &&
		!args.formMethod
	);
}

/**
 * A loader's (or action's) data as the page receives it: `data()`'s value unwrapped and passed through
 * JSON (dates as strings, functions and `undefined` fields dropped), as React Router's patched types had it.
 */
export type SerializeFrom<T> = T extends (...args: any[]) => unknown
	? SerializedData<DataFrom<T>>
	: T;

type DataFrom<T> = 0 extends 1 & T
	? undefined
	: T extends (...args: any[]) => unknown
		? VoidToUndefined<Awaited<ReturnType<T>>>
		: undefined;

type VoidToUndefined<T> = IsVoid<T> extends true ? undefined : T;

type IsVoid<T> =
	(<U>() => U extends T ? 1 : 2) extends <U>() => U extends void ? 1 : 2
		? true
		: false;

type SerializedData<T> = T extends Response
	? never
	: T extends DataWithResponseInit<infer U>
		? Serialize<U>
		: Serialize<T>;

type Serialize<T> = T extends string | number | boolean | null | undefined
	? T
	: T extends Date | URL
		? string
		: T extends ((...args: any[]) => unknown) | symbol
			? undefined
			: T extends Promise<unknown> | bigint
				? never
				: T extends
							| ReadonlyMap<unknown, unknown>
							| ReadonlySet<unknown>
							| RegExp
							| Error
					? Record<string, never>
					: T extends []
						? []
						: T extends readonly [infer F, ...infer R]
							? [Serialize<F>, ...Serialize<R>]
							: T extends Array<infer U>
								? Array<Serialize<U>>
								: T extends readonly unknown[]
									? readonly Serialize<T[number]>[]
									: T extends Record<any, any>
										? { [K in keyof T]: Serialize<T[K]> }
										: undefined;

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

export function metaTitle(args: Pick<MetaTagsArgs, "title" | "ogTitle">) {
	return [
		{
			title:
				args.title === "sendou.ink" ? args.title : `${args.title} | sendou.ink`,
		},
		{
			property: "og:title",
			content: args.ogTitle ?? args.title,
		},
	];
}

export function metaTags(args: MetaTagsArgs) {
	const image = args.image ?? {
		url: DEFAULT_OG_IMAGE,
		dimensions: OG_IMAGE_DIMENSIONS,
	};

	const truncatedDescription = args.description
		? truncateBySentence(args.description, 300)
		: null;

	const result = [
		...metaTitle(args),
		args.description
			? {
					name: "description",
					content: truncatedDescription,
				}
			: null,
		args.description
			? {
					property: "og:description",
					content: truncatedDescription,
				}
			: null,
		{
			property: "og:site_name",
			content: "sendou.ink",
		},
		{
			property: "og:type",
			content: "website",
		},
		{
			property: "og:url",
			content: `${SENDOU_INK_BASE_URL}${args.url ?? args.location.pathname}`,
		},
		{
			property: "og:image",
			content: image.url,
		},
		{
			name: "twitter:card",
			content: isLargeImage(image) ? "summary_large_image" : "summary",
		},
	].filter((val) => val !== null);

	if (image.dimensions) {
		result.push({
			property: "og:image:width",
			content: String(image.dimensions.width),
		});

		result.push({
			property: "og:image:height",
			content: String(image.dimensions.height),
		});
	}

	return result;
}

function isLargeImage(image: OpenGraphImage) {
	if (!image.dimensions) return true;

	return image.dimensions.width >= LARGE_IMAGE_MIN_WIDTH;
}

// xxx: seems like we can get rid of this?
/** Meta descriptors (`{ title }`, `{ name, content }`, `{ property, content }`) as Solid head tags; `tagName` descriptors are dropped. */
export function metaTagsToHeadTags(
	descriptors: Array<Record<string, unknown>>,
): HeadTag[] {
	return descriptors.flatMap((descriptor): HeadTag[] => {
		if ("title" in descriptor) {
			return [{ tag: "title", props: { children: String(descriptor.title) } }];
		}
		if ("tagName" in descriptor) return [];

		const props: Record<string, string> = {};
		for (const key of ["name", "property", "content"] as const) {
			if (typeof descriptor[key] === "string") props[key] = descriptor[key];
		}

		return [{ tag: "meta", props }];
	});
}
