import {
	authSessionStorage,
	IMPERSONATED_SESSION_KEY,
	SESSION_KEY,
} from "~/features/auth/core/session.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { redirect } from "~/utils/http";
import { safeReturnTo } from "~/utils/remix.server";
import { logInAsSearchParams } from "../dev-tools-search-params";
import { requireDevTools } from "../dev-tools-utils.server";

// a GET so that the link a scenario run prints can be opened straight from a terminal
export const GET = async ({ request }: HandlerArgs) => {
	requireDevTools(request);

	const { userId, returnTo } = logInAsSearchParams.parse(request);

	const session = await authSessionStorage.getSession(
		request.headers.get("Cookie"),
	);

	if (userId && userId !== session.get(SESSION_KEY)) {
		session.set(IMPERSONATED_SESSION_KEY, userId);
	} else {
		session.unset(IMPERSONATED_SESSION_KEY);
	}

	throw redirect(safeReturnTo(returnTo) ?? "/", {
		headers: {
			"Set-Cookie": await authSessionStorage.commitSession(session),
		},
	});
};
