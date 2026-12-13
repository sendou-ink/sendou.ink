/**
 * The reads of the article pages: router queries over server functions, preloaded by their routes (`app/routes.ts`)
 * and read where the pages show them. Read over HTTP they are GET requests whose answers the client may keep for a
 * while ({@link ARTICLES_CACHE_CONTROL}), articles being the same for everyone.
 */
import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import { notFoundIfNullish } from "~/utils/remix.server";
import { ARTICLES_CACHE_CONTROL } from "../articles-constants";
import * as Articles from "../core/Articles.server";

const MAX_ARTICLES_COUNT = 100;

// xxx: the cached answers outlive a deploy: the URL of a call is only its function id and arguments, so after a deploy a browser feeds an older build's answer (possibly of another shape) to the new code until it expires

/** The newest articles of `/a`, newest first. */
export const newestArticles = query(async () => {
	"use server";

	return respond(await Articles.mostRecent(MAX_ARTICLES_COUNT), {
		headers: { "Cache-Control": ARTICLES_CACHE_CONTROL },
	});
}, "newestArticles");

/** The article of the slug with its body, a 404 when there is no such article. */
export const article = query(async (slug: string) => {
	"use server";

	return respond(notFoundIfNullish(Articles.findBySlug(slug)), {
		headers: { "Cache-Control": ARTICLES_CACHE_CONTROL },
	});
}, "article");
