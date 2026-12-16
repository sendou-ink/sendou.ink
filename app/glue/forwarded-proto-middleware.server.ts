import type { StartMiddleware } from "@solidjs/vite-plugin";
import { REDIRECT_HEADER } from "@solidjs/web/server-functions";

/**
 * Behind a TLS terminating proxy the server sees `http://` request URLs, and the server function
 * transport makes a redirect target absolute against them. The client router then takes
 * `http://sendou.ink/…` for another origin and reloads the whole document there instead of navigating.
 * This puts the scheme the browser used (`X-Forwarded-Proto`) back on same-host redirect targets.
 */
export const forwardedProtoMiddleware: StartMiddleware = async (
	event,
	next,
) => {
	const response = await next();
	const redirect = response.headers.get(REDIRECT_HEADER);
	const forwardedProto = event.request.headers
		.get("X-Forwarded-Proto")
		?.split(",")[0]
		.trim();
	if (!redirect || forwardedProto !== "https") return response;

	const requestOrigin = new URL(event.request.url).origin;
	const [status, target] = splitOnce(redirect, " ");
	if (!target.startsWith(`${requestOrigin}/`) || !target.startsWith("http:")) {
		return response;
	}
	const rewritten = `${status} https:${target.slice("http:".length)}`;
	try {
		response.headers.set(REDIRECT_HEADER, rewritten);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		headers.set(REDIRECT_HEADER, rewritten);
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
	}
};

function splitOnce(value: string, separator: string): [string, string] {
	const at = value.indexOf(separator);

	return at < 0 ? [value, ""] : [value.slice(0, at), value.slice(at + 1)];
}
