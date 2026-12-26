import type { StartMiddleware } from "@solidjs/vite-plugin";
import { pageUrlOf } from "~/modules/server-functions/page-url.server";
import { redirect } from "~/utils/http";
import * as Redirect from "./core/Redirect";

/**
 * Redirects moved pages for every kind of request (documents, data, resource routes), see {@link Redirect.resolve},
 * and reads of a path starting with many slashes, which matches no page, to the path with one.
 */
export const redirectsMiddleware: StartMiddleware = async (
	{ request },
	next,
) => {
	const url = await pageUrlOf(request);
	const isRead = request.method === "GET" || request.method === "HEAD";
	if (isRead && url.pathname.startsWith("//")) {
		throw redirect(url.pathname.replace(/^\/+/, "/") + url.search);
	}

	const redirectTo = Redirect.resolve(url);
	if (redirectTo) throw redirect(redirectTo);

	return next();
};
