/**
 * The page a server function call is made for, sent along as a header: the request's own URL is the endpoint's, while
 * the middleware running for the root queries (the ban check's `/suspended` exemption, the language of the page's
 * search params) wants the page's. Not an argument, so that the queries stay cached across pages.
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
