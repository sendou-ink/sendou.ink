import type { StartMiddleware } from "@solidjs/vite-plugin";
import { pageUrlOf } from "~/modules/server-functions/page-url.server";
import {
	AUTH_SESSION_COOKIE_NAME,
	legacySessionMigrationCookies,
} from "./session.server";
import {
	getUserFromRequest,
	userAsyncLocalStorage,
} from "./user-context.server";

export const userMiddleware: StartMiddleware = async ({ request }, next) => {
	const { user, staleSessionCookie } = await getUserFromRequest(
		request,
		await pageUrlOf(request),
	);

	const response = await userAsyncLocalStorage.run({ user }, () => next());

	const migration = await legacySessionMigrationCookies(
		request.headers.get("Cookie"),
	);
	const sessionCookie = staleSessionCookie ?? migration?.hostOnly;

	if (sessionCookie && !setsAuthSessionCookie(response)) {
		response.headers.append("Set-Cookie", sessionCookie);
	}

	if (migration) {
		response.headers.append("Set-Cookie", migration.expireLegacy);
	}

	return response;
};

function setsAuthSessionCookie(response: Response) {
	return response.headers
		.getSetCookie()
		.some((cookie) => cookie.startsWith(`${AUTH_SESSION_COOKIE_NAME}=`));
}
