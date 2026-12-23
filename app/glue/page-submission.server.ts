/** A form posted to a page without JavaScript runs that page's action, as React Router's document POST. */
import type { StartMiddleware } from "@solidjs/vite-plugin";
import { routes } from "~/routes";
import { leafPageMatch } from "./route-match";
import { isRouteErrorValue } from "./types";

export const pageSubmissionMiddleware: StartMiddleware = async (
	event,
	next,
) => {
	const url = new URL(event.request.url);
	if (!isDocumentPost(event.request, url)) return next();

	return (await submitPageAction(event.request, url)) ?? next();
};

function isDocumentPost(request: Request, url: URL) {
	return (
		request.method === "POST" &&
		!url.pathname.startsWith("/_server") &&
		/^(application\/x-www-form-urlencoded|multipart\/form-data)/.test(
			request.headers.get("Content-Type") ?? "",
		)
	);
}

/**
 * Runs the action of the page route a no-JS form posted to (an index route for `?index`): its redirect is the
 * answer, otherwise the page is shown again with a GET. `null` when the page has no action.
 * A thrown error response answers with its status.
 */
async function submitPageAction(request: Request, url: URL) {
	const search = new URLSearchParams(url.search);
	const target = leafPageMatch(routes, url.pathname, {
		index: search.has("index"),
	});
	const act = target?.info.act;
	if (!target || !act) return null;

	search.delete("index");
	const pagePath = `${url.pathname}${search.size > 0 ? `?${search}` : ""}`;

	let result: unknown;
	try {
		result = await act({
			params: target.params,
			pagePath,
			// biome-ignore lint/plugin: the glue hands the posted form to the route's own action, which parses it
			body: await request.formData(),
		});
	} catch (error) {
		if (error instanceof Response) return error;
		throw error;
	}

	// React Router would render the error boundary: the status and the error, without the page around it
	if (isRouteErrorValue(result)) {
		const { status, statusText, data } = result.__routeError;
		return new Response(
			typeof data === "string" ? data : statusText || String(status),
			{ status },
		);
	}

	return new Response(null, { status: 303, headers: { Location: pagePath } });
}
