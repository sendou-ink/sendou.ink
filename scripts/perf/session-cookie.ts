/**
 * Mints the `__Host-session` cookie of a logged-in user for the servers under measurement, so no build
 * with the e2e impersonation flag is needed. It is the cookie session storage's format: base64 JSON of the
 * session data, signed with HMAC-SHA256 of the shared perf secret.
 */
import crypto from "node:crypto";
import { PERF_SESSION_SECRET } from "./workspace.ts";

/** `Cookie` header value logging the request in as `userId`. */
export function sessionCookieHeader(userId: number) {
	const value = Buffer.from(JSON.stringify({ user: userId })).toString(
		"base64",
	);
	const signature = crypto
		.createHmac("sha256", PERF_SESSION_SECRET)
		.update(value)
		.digest("base64")
		.replace(/[=]+$/, "");

	return `__Host-session=${encodeURIComponent(`${value}.${signature}`)}`;
}
