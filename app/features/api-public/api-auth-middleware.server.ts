import type { MiddlewareFunction } from "react-router";
import { userAsyncLocalStorage } from "~/features/auth/core/user-context.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { getTokenInfo } from "./api-public-utils.server";

const USER_IDS_PATTERN = /^\/api\/user\/[^/]+\/ids$/;
const READ_ONLY_METHODS = new Set(["GET", "HEAD"]);

function extractToken(req: Request): string | null {
	const authHeader = req.headers.get("Authorization");
	if (!authHeader) return null;
	return authHeader.replace("Bearer ", "");
}

function isPublicRoute(request: Request, url: URL): boolean {
	if (request.method !== "GET") return false;
	return USER_IDS_PATTERN.test(url.pathname);
}

export const apiAuthMiddleware: MiddlewareFunction<Response> = async (
	{ request, url },
	next,
) => {
	if (request.method === "OPTIONS") {
		return next();
	}

	if (isPublicRoute(request, url)) {
		return next();
	}

	const token = extractToken(request);
	if (!token) {
		return Response.json(
			{ error: "Missing Authorization header" },
			{ status: 401 },
		);
	}

	const tokenInfo = getTokenInfo(token);
	if (!tokenInfo) {
		return Response.json({ error: "Invalid token" }, { status: 401 });
	}

	if (Bans.isBanned(tokenInfo.userId)) {
		return Response.json({ error: "User is banned" }, { status: 403 });
	}

	if (!READ_ONLY_METHODS.has(request.method) && tokenInfo.type !== "write") {
		return Response.json({ error: "Write token required" }, { status: 403 });
	}

	const user = await UserRepository.findLeanById(tokenInfo.userId);
	if (!user) {
		return Response.json({ error: "User not found" }, { status: 401 });
	}

	return userAsyncLocalStorage.run({ user }, () => next());
};
