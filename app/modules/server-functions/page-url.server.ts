import { calledServerFunctionId } from "./called-function";
import { claimedPagePath } from "./page-path-header";

/**
 * The request's URL, for a read of a root query the one of the page it is read for: middleware such as the ban check's
 * open paths and the language of the page's search params decide by it. Only taken from the request's page path header
 * for the root queries, which every page reads, so a claimed page can't lend its exemption to another page's functions.
 */
export async function pageUrlOf(request: Request) {
	const url = new URL(request.url);
	const calledId = calledServerFunctionId(url);
	const pagePath = calledId ? claimedPagePath(request) : null;
	if (!pagePath) return url;

	const { ROOT_QUERY_FUNCTIONS } = await import(
		"~/features/layout/api/root-queries"
	);
	// by id: the registered function is the bare one, a module's export the reference wrapping it
	const isRootQuery = ROOT_QUERY_FUNCTIONS.some(
		({ read }) => (read as { id?: string }).id === calledId,
	);

	return isRootQuery ? new URL(pagePath, url.origin) : url;
}
