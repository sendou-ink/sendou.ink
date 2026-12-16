/**
 * The page a server function call is made for, sent along as a header: the server function request's own
 * URL is the endpoint's, while middleware (the ban check's `/suspended` exemption) and loaders (a layout
 * redirecting to the canonical URL of the page) want the page's, as React Router gave them. The query keys
 * stay per route: the header is not an argument.
 */
export const PAGE_PATH_HEADER = "Sendou-Page-Path";

/** The header value for a page path, encoded as header values only take ASCII. */
export function encodePagePath(pagePath: string) {
	return encodeURIComponent(pagePath);
}

/** The page path a request claims to be made for, `null` without a valid same-origin one. */
export function claimedPagePath(request: Request) {
	const value = request.headers.get(PAGE_PATH_HEADER);
	if (!value) return null;

	let pagePath: string;
	try {
		pagePath = decodeURIComponent(value);
	} catch {
		return null;
	}
	if (!pagePath.startsWith("/") || pagePath.startsWith("//")) return null;

	return pagePath;
}

/** Whether `pathname` is the page `routePathname` (a route's own path) or a page below it. */
export function isPathWithin(pathname: string, routePathname: string) {
	if (routePathname === "/") return pathname.startsWith("/");

	return pathname === routePathname || pathname.startsWith(`${routePathname}/`);
}
