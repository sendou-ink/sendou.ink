import { setTimeout as sleep } from "node:timers/promises";
import * as v from "valibot";
import { ServerConfig } from "~/config.server";
import * as DiscordOAuth from "~/features/auth/core/DiscordOAuth.server";
import { fetchWithTimeout } from "~/utils/fetch";
import { logger } from "~/utils/logger";
import { LINKED_ROLE_CALLBACK_URL } from "../discord-constants";
import type { SendouInkDiscordMetadata } from "../discord-types";

const API_URL = "https://discord.com/api/v10";
const TIMEOUT_MS = 10_000;
const MAX_RATE_LIMIT_RETRIES = 3;

/**
 * OAuth flow of the linked role verification URL. Separate from log in: it asks for the
 * `role_connections.write` scope and the tokens are stored to update the metadata later.
 */
const LINKED_ROLE_FLOW: DiscordOAuth.Flow = {
	scopes: ["identify", "role_connections.write"],
	callbackPath: LINKED_ROLE_CALLBACK_URL,
	pkce: false,
	stateCookie: { name: "discord_linked_role", path: "/discord" },
};

export type DiscordTokens = DiscordOAuth.Tokens;

/** Starts the linked role OAuth flow, see {@link DiscordOAuth.authorizationRedirect}. */
export function linkedRoleAuthorizationRedirect() {
	return DiscordOAuth.authorizationRedirect(LINKED_ROLE_FLOW);
}

/** Finishes the linked role OAuth flow on its callback, see {@link DiscordOAuth.exchangeCode}. */
export function exchangeLinkedRoleCode(request: Request) {
	return DiscordOAuth.exchangeCode(request, LINKED_ROLE_FLOW);
}

const userSchema = v.object({ id: v.string() });
const rateLimitSchema = v.object({ retry_after: v.number() });

/** Discord id of the user the access token belongs to. */
export async function fetchUserId(accessToken: string) {
	const response = await fetchWithTimeout(
		`${API_URL}/users/@me`,
		{ headers: { Authorization: `Bearer ${accessToken}` } },
		TIMEOUT_MS,
	);
	if (!response.ok) {
		throw new Error(
			`Fetching Discord user failed: [${response.status}] ${await response.text()}`,
		);
	}

	return v.parse(userSchema, await response.json()).id;
}

/** New tokens for the refresh token, `null` if Discord no longer accepts it (e.g. the user deauthorized the app). */
export async function refreshTokens(
	refreshToken: string,
): Promise<DiscordTokens | null> {
	try {
		return await DiscordOAuth.refreshTokens(LINKED_ROLE_FLOW, refreshToken);
	} catch (error) {
		if (
			error instanceof DiscordOAuth.OAuthError &&
			error.code === "invalid_grant"
		) {
			return null;
		}

		throw error;
	}
}

/**
 * Replaces the user's linked role metadata. Waits out rate limits. Resolves to `"UNAUTHORIZED"`
 * if Discord no longer accepts the access token.
 */
export async function putRoleConnection({
	accessToken,
	platformUsername,
	metadata,
}: {
	accessToken: string;
	platformUsername: string;
	metadata: SendouInkDiscordMetadata;
}): Promise<"OK" | "UNAUTHORIZED"> {
	for (let attempt = 0; ; attempt++) {
		const response = await fetchWithTimeout(
			`${API_URL}/users/@me/applications/${ServerConfig.discord.clientId}/role-connection`,
			{
				method: "PUT",
				body: JSON.stringify({ platform_username: platformUsername, metadata }),
				headers: {
					Authorization: `Bearer ${accessToken}`,
					"Content-Type": "application/json",
				},
			},
			TIMEOUT_MS,
		);

		if (response.ok) return "OK";
		if (response.status === 401) return "UNAUTHORIZED";

		if (response.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
			const retryAfterSeconds = await retryAfter(response);
			logger.warn(
				`Discord role connection rate limited, retrying in ${retryAfterSeconds}s`,
			);
			await sleep(retryAfterSeconds * 1000);
			continue;
		}

		throw new Error(
			`Pushing Discord role connection failed: [${response.status}] ${await response.text()}`,
		);
	}
}

async function retryAfter(response: Response) {
	const body = v.safeParse(
		rateLimitSchema,
		await response.json().catch(() => null),
	);

	return body.success ? body.output.retry_after : 60;
}
