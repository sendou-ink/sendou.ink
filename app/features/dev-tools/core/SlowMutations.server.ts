/**
 * The dev tools' "Slow mutations" switch: while it's on, every mutation server function call (a `POST` to `/_server/<id>`)
 * waits {@link DELAY_MS} before it's handled, for seeing optimistic
 * updates and pending states hold up while the server is slow. Query calls are `GET`s and never delayed here, see
 * `SlowLoaders.server.ts` for those. Held in memory, so a server restart turns it off.
 */

const DELAY_MS = 2500;
const SERVER_FUNCTION_PATH_PREFIX = "/_server/";

let isEnabled = false;

export function enabled() {
	return isEnabled;
}

export function setEnabled(value: boolean) {
	isEnabled = value;
}

export async function delay(request: Request) {
	if (!isEnabled || !isMutationCall(request)) return;

	await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
}

function isMutationCall(request: Request) {
	if (request.method === "GET" || request.method === "HEAD") return false;

	return new URL(request.url).pathname.startsWith(SERVER_FUNCTION_PATH_PREFIX);
}
