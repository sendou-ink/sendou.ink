import type { StartMiddleware } from "@solidjs/vite-plugin";

/**
 * Behind a TLS terminating proxy the server sees `http://` request URLs. This puts the scheme the browser used
 * (`X-Forwarded-Proto`) back on the request, which Solid compares with the `Origin` and `Referer` headers: a mutation
 * only answers with the page's changed queries when they agree, and a redirect target on another scheme loads the
 * whole document instead of navigating.
 */
export const forwardedProtoMiddleware: StartMiddleware = (event, next) => {
	const { request } = event;
	const forwardedProto = request.headers
		.get("X-Forwarded-Proto")
		?.split(",")[0]
		.trim();

	if (forwardedProto === "https" && request.url.startsWith("http:")) {
		event.request = new Request(
			`https:${request.url.slice("http:".length)}`,
			request,
		);
	}

	return next();
};
