import { type PageMiddleware, redirect } from "~/utils/http";
import * as UserRepository from "./UserRepository.server";
import { userPageRedirectPath } from "./user-page-urls";

/** Redirects a document request of a user page to the user's preferred URL before it renders, as the `userPageRedirect` query does a client navigation. */
export const userPageRedirectMiddleware: PageMiddleware = async (
	{ request },
	next,
	{ params },
) => {
	const user = await UserRepository.findPageUserByIdentifier(
		params.identifier!,
	);
	const redirectPath = user
		? userPageRedirectPath(new URL(request.url), user)
		: null;

	return redirectPath ? redirect(redirectPath) : next();
};
