import { type MiddlewareFunction, redirect } from "react-router";
import * as Redirect from "./core/Redirect";

/** Redirects moved pages for every kind of request (documents, data, resource routes), see {@link Redirect.resolve}. */
export const redirectsMiddleware: MiddlewareFunction<Response> = (
	{ url },
	next,
) => {
	const redirectTo = Redirect.resolve(url);
	if (redirectTo) throw redirect(redirectTo);

	return next();
};
