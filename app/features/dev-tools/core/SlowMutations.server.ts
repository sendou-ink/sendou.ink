/**
 * The dev tools' "Slow mutations" switch: while it's on, every mutation server function call (a `POST` to `/_server/<id>`,
 * which is also how a route action is submitted) waits {@link DELAY_MS} before it's handled, for seeing optimistic
 * updates and pending states hold up while the server is slow. Query calls are `GET`s and never delayed here, see
 * `SlowLoaders.server.ts` for those. Held in memory, so a server restart turns it off.
 */

const DELAY_MS = 2500;
const SERVER_FUNCTION_PATH_PREFIX = "/_server/";

let isEnabled = false;

/** Whether mutation server function calls are slowed down. */
export function enabled() {
	return isEnabled;
}

/** Turns slowing down mutation server function calls on or off. */
export function setEnabled(value: boolean) {
	isEnabled = value;
}

/** Waits before a mutation server function call is handled while the switch is on. */
export async function delay(request: Request) {
	if (!isEnabled || !isMutationCall(request)) return;

	await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
}

function isMutationCall(request: Request) {
	if (request.method === "GET" || request.method === "HEAD") return false;

	return new URL(request.url).pathname.startsWith(SERVER_FUNCTION_PATH_PREFIX);
}
