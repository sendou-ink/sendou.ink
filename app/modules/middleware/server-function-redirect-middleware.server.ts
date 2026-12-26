import type { StartMiddleware } from "@solidjs/vite-plugin";

/**
 * Answers a redirect a middleware throws at a server function call (e.g. a banned user's to `/suspended`) in the
 * transport's form, which the router follows: a plain 302 would be followed by `fetch` to an HTML page.
 */
export const serverFunctionRedirectMiddleware: StartMiddleware = async (
	{ request },
	next,
) => {
	try {
		return await next();
	} catch (error) {
		const url = new URL(request.url);
		const redirect =
			error instanceof Response && url.pathname.startsWith("/_server")
				? asServerFunctionRedirect(error, url)
				: null;
		if (redirect) return redirect;
		throw error;
	}
};

function asServerFunctionRedirect(response: Response, url: URL) {
	const location = response.headers.get("Location");
	if (!location || response.status < 300 || response.status >= 400) {
		return null;
	}

	const headers = new Headers();
	for (const cookie of response.headers.getSetCookie()) {
		headers.append("Set-Cookie", cookie);
	}
	headers.set(
		"X-Server-Function-Redirect",
		`${response.status} ${new URL(location, url)}`,
	);

	return new Response(null, { status: 200, headers });
}
