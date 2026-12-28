const SERVER_FUNCTION_PATH_REGEX = /^\/_server\/(?:data\/)?([^/]+)$/;

/** The id of the server function a request to the URL calls: a query (`/_server/data/<id>`) or a mutation (`/_server/<id>`). `null` when it calls none. */
export function calledServerFunctionId(url: URL): string | null {
	const functionId = url.pathname.match(SERVER_FUNCTION_PATH_REGEX)?.[1];

	if (!functionId) return null;

	try {
		return decodeURIComponent(functionId);
	} catch {
		return null;
	}
}
