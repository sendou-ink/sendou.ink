import { isbot } from "isbot";
import * as v from "valibot";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { isAdmin, isStaff } from "~/modules/permissions/utils";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { redirect } from "~/utils/http";
import { logger } from "~/utils/logger";
import {
	badRequest,
	canAccessLohiEndpoint,
	errorToast,
	errorToastWithRedirect,
	forbidden,
	safeReturnTo,
	successToastWithRedirect,
} from "~/utils/remix.server";
import type { AnySyncSchema } from "~/utils/schema";
import { ADMIN_PAGE, authErrorUrl, SETTINGS_PAGE } from "~/utils/urls";
import * as LogInLinkRepository from "../LogInLinkRepository.server";
import * as DiscordAvatar from "./DiscordAvatar.server";
import * as DiscordLogIn from "./DiscordLogIn.server";
import * as DiscordOAuth from "./DiscordOAuth.server";
import * as DiscordRefresh from "./DiscordRefresh.server";
import type { AuthErrorCode } from "./errors";
import {
	authSessionStorage,
	IMPERSONATED_SESSION_KEY,
	SESSION_KEY,
} from "./session.server";
import { getUser, isImpersonating, requireUser } from "./user.server";

const returnToSchema = v.object({
	returnTo: v.optional(v.string()),
});

export const callbackHandler = defineHandler(async ({ request, url }) => {
	const refresh = await DiscordRefresh.flaggedRefresh(request);
	if (refresh !== null) {
		return refreshCallback({ request, url, refresh });
	}

	// biome-ignore lint/plugin: OAuth callback param, its name and values defined by the provider
	if (url.searchParams.get("error") === "access_denied") {
		// https://www.oauth.com/oauth2-servers/server-side-apps/possible-errors/

		throw redirect(authErrorUrl("aborted"));
	}

	try {
		const profile = await DiscordLogIn.authenticate(request);
		const userId = await DiscordLogIn.upsertUser(profile);

		const session = await authSessionStorage.getSession();

		session.set(SESSION_KEY, userId);

		const returnTo = safeReturnTo(
			await DiscordLogIn.returnToFromCookie(request),
		);
		const headers = new Headers();
		headers.append(
			"Set-Cookie",
			await authSessionStorage.commitSession(session),
		);
		headers.append("Set-Cookie", await DiscordLogIn.returnToCookieHeader(null));

		return redirect(returnTo ?? "/", { headers });
	} catch (error) {
		if (error instanceof Error) {
			logger.error(
				`Error during authentication (${classifyAuthError(error)}):`,
				error,
			);
			throw redirect(authErrorUrl(classifyAuthError(error)));
		}

		throw error;
	}
});

export const refreshFromDiscordHandler = defineHandler(
	{ body: returnToSchema, onInvalidBody: "errorToast" },
	async ({ request, body }) => {
		const user = requireUser();
		const returnTo = safeReturnTo(body.returnTo ?? null);

		if (await isImpersonating(request)) {
			errorToastWithRedirect({
				url: returnTo ?? SETTINGS_PAGE,
				message: "Can't refresh from Discord while impersonating",
			});
		}

		if (DiscordRefresh.isOnCooldown(user.id)) {
			errorToastWithRedirect({
				url: returnTo ?? SETTINGS_PAGE,
				message: REFRESH_COOLDOWN_MESSAGE,
			});
		}

		const response = DiscordLogIn.authorizationRedirect({ prompt: "none" });
		response.headers.append(
			"Set-Cookie",
			await DiscordRefresh.flagCookieHeader({ userId: user.id, returnTo }),
		);

		return response;
	},
);

export const logOutHandler = defineHandler(async ({ request }) => {
	const session = await authSessionStorage.getSession(
		request.headers.get("Cookie"),
	);
	return redirect("/", {
		headers: { "Set-Cookie": await authSessionStorage.destroySession(session) },
	});
});

export const logInHandler = defineHandler(
	{ body: returnToSchema, onInvalidBody: "errorToast" },
	async ({ body }) => {
		const response = DiscordLogIn.authorizationRedirect();
		// a refresh abandoned midway must not turn this log in into one
		response.headers.append(
			"Set-Cookie",
			await DiscordRefresh.clearFlagCookieHeader(),
		);
		response.headers.append(
			"Set-Cookie",
			await DiscordLogIn.returnToCookieHeader(
				safeReturnTo(body.returnTo ?? null),
			),
		);

		return response;
	},
);

export const impersonateHandler = defineHandler(
	{ body: returnToSchema, onInvalidBody: "errorToast" },
	async ({ request, url, body }) => {
		if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
			const user = requireUser();
			if (!user.roles.includes("ADMIN") && !user.roles.includes("DEV")) {
				forbidden();
			}

			if (user.roles.includes("DEV") && !user.roles.includes("ADMIN")) {
				// biome-ignore lint/plugin: a missing or malformed `id` must 400, not fall back to a default
				const targetId = Number(url.searchParams.get("id"));
				if (isAdmin({ id: targetId }) || isStaff({ id: targetId })) {
					forbidden();
				}
			}
		}

		const returnTo = safeReturnTo(body.returnTo ?? null);

		const session = await authSessionStorage.getSession(
			request.headers.get("Cookie"),
		);

		const realUserId = session.get(SESSION_KEY);

		// biome-ignore-start lint/plugin: a missing or malformed `id` must 400, not fall back to a default
		const rawId = url.searchParams.get("id");

		const userId = Number(url.searchParams.get("id"));
		// biome-ignore-end lint/plugin: a missing or malformed `id` must 400, not fall back to a default
		if (!rawId || Number.isNaN(userId)) badRequest();

		logger.info(
			`Impersonation: user ${realUserId} started impersonating user ${userId}`,
		);

		session.set(IMPERSONATED_SESSION_KEY, userId);

		throw redirect(returnTo ?? ADMIN_PAGE, {
			headers: {
				"Set-Cookie": await authSessionStorage.commitSession(session),
			},
		});
	},
);

export const stopImpersonatingHandler = defineHandler(
	{ body: returnToSchema, onInvalidBody: "errorToast" },
	async ({ request, body }) => {
		const returnTo = safeReturnTo(body.returnTo ?? null);

		const session = await authSessionStorage.getSession(
			request.headers.get("Cookie"),
		);

		const realUserId = session.get(SESSION_KEY);
		const impersonatedUserId = session.get(IMPERSONATED_SESSION_KEY);

		logger.info(
			`Impersonation: user ${realUserId} stopped impersonating user ${impersonatedUserId}`,
		);

		session.unset(IMPERSONATED_SESSION_KEY);

		throw redirect(returnTo ?? ADMIN_PAGE, {
			headers: {
				"Set-Cookie": await authSessionStorage.commitSession(session),
			},
		});
	},
);

// alternative log-in flow via the Lohi Discord bot, a workaround for when the site can't reach
// Discord (rate limits etc.). Only light validation as we trust Lohi; these params are
// infrastructure conventions and intentionally bypass app/modules/search-params/
function parseSearchParams<T extends AnySyncSchema>({
	request,
	schema,
}: {
	request: Request;
	schema: T;
}): v.InferOutput<T> {
	const searchParams = Object.fromEntries(new URL(request.url).searchParams);

	try {
		return v.parse(schema, searchParams);
	} catch (e) {
		logger.error("Error parsing search params", e);

		errorToast("Validation failed");
	}
}

const createLogInLinkSchema = v.object({
	discordId: v.string(),
	discordAvatar: v.optional(v.nullable(v.string())),
	discordName: v.string(),
	discordUniqueName: v.string(),
	// the name & avatar sync it was used for is retired
	updateOnly: v.optional(v.picklist(["true", "false"])),
});

export const createLogInLinkHandler = defineHandler(async ({ request }) => {
	const data = parseSearchParams({
		request,
		schema: createLogInLinkSchema,
	});

	if (!canAccessLohiEndpoint(request)) {
		forbidden();
	}

	if (data.updateOnly === "true") return null;

	const user = await UserRepository.upsert({
		discordId: data.discordId,
		defaultName: DiscordLogIn.defaultName({
			displayName: data.discordName,
			handle: data.discordUniqueName,
		}),
		discordUniqueName: data.discordUniqueName,
	});

	await DiscordAvatar.syncForUser({
		user,
		discordId: data.discordId,
		newHash: data.discordAvatar ?? null,
	});

	const createdLink = await LogInLinkRepository.insert(user.id);

	return {
		code: createdLink.code,
	};
});

const logInViaLinkSchema = v.object({
	code: v.string(),
});

export const logInViaLinkHandler = defineHandler(async ({ request }) => {
	// make sure Discord link preview doesn't consume the login link
	const userAgent = request.headers.get("user-agent");
	if (userAgent && isbot(userAgent)) {
		return null;
	}

	const data = parseSearchParams({
		request,
		schema: logInViaLinkSchema,
	});
	const user = getUser();

	if (user) {
		throw redirect("/");
	}

	const result = await LogInLinkRepository.findValidByCode(data.code);
	if (!result) {
		badRequest();
	}
	const userId = result.userId;

	const session = await authSessionStorage.getSession(
		request.headers.get("Cookie"),
	);

	session.set(SESSION_KEY, userId);

	await LogInLinkRepository.deleteByCode(data.code);

	throw redirect("/", {
		headers: { "Set-Cookie": await authSessionStorage.commitSession(session) },
	});
});

function classifyAuthError(error: Error): AuthErrorCode {
	const message = error.message;

	if (
		message.includes("rate limited") ||
		(error instanceof DiscordOAuth.TokenRequestError && error.status === 429)
	) {
		return "discordOverloaded";
	}

	if (message === "Unverified user") {
		return "unverifiedEmail";
	}

	if (error instanceof DiscordOAuth.MissingStateError) {
		return "browserPrivacy";
	}

	return "unknown";
}

const REFRESH_COOLDOWN_MESSAGE =
	"You can refresh from Discord once every 10 minutes";

async function refreshCallback({
	request,
	url,
	refresh,
}: {
	request: Request;
	url: URL;
	refresh: DiscordRefresh.FlaggedRefresh;
}) {
	const headers = {
		"Set-Cookie": await DiscordRefresh.clearFlagCookieHeader(),
	};
	const returnTo = safeReturnTo(refresh.returnTo) ?? SETTINGS_PAGE;
	function failed(message: string): never {
		errorToastWithRedirect({ url: returnTo, message, headers });
	}

	// biome-ignore lint/plugin: OAuth callback param, its name and values defined by the provider
	if (url.searchParams.has("error")) {
		failed("Refreshing from Discord was canceled");
	}

	const user = getUser();
	if (!user || user.id !== refresh.userId || (await isImpersonating(request))) {
		failed("Refreshing from Discord failed");
	}

	if (DiscordRefresh.isOnCooldown(user.id)) {
		failed(REFRESH_COOLDOWN_MESSAGE);
	}
	DiscordRefresh.startCooldown(user.id);

	const failureMessage = await refreshUserFromDiscord({
		request,
		discordId: user.discordId,
	});
	if (failureMessage) failed(failureMessage);

	successToastWithRedirect({
		url: returnTo,
		message: "Your avatar, name and connections were refreshed from Discord",
		headers,
	});
}

async function refreshUserFromDiscord({
	request,
	discordId,
}: {
	request: Request;
	discordId: string;
}) {
	try {
		const profile = await DiscordLogIn.authenticate(request);

		if (profile.user.id !== discordId) {
			return "The Discord account you authorized is not the one linked to your sendou.ink account";
		}

		await DiscordLogIn.upsertUser(profile);

		return null;
	} catch (error) {
		logger.error("Error during refresh from Discord:", error);

		return error instanceof Error &&
			classifyAuthError(error) === "discordOverloaded"
			? "Discord is overloaded right now, try again later"
			: "Refreshing from Discord failed";
	}
}
