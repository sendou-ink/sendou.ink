import { type MiddlewareFunction, redirect } from "~/utils/http";
import { tournamentLandingPageOf } from "./tournament-utils.server";

/** Redirects a document request of `/to/:id` before anything renders. A tournament that can't be shown is left for the page to answer. */
export const tournamentLandingMiddleware: MiddlewareFunction<Response> = async (
	{ params },
	next,
) => {
	const landingPage = await tournamentLandingPageOf(params).catch(() => null);

	return landingPage ? redirect(landingPage) : next();
};
