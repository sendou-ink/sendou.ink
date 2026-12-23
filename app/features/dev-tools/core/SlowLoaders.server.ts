/**
 * The dev tools' "Slow loaders" switch: while it's on, every GET request (a page load, a query,
 * a resource route) waits {@link DELAY_MS} before it's
 * handled, for seeing pending states and what a slow connection to the server looks like.
 * Held in memory, so a server restart turns it off.
 */

const DELAY_MS = 2500;
const DEV_TOOLS_PATH_PREFIX = "/dev/";

let isEnabled = false;

/** Whether GET requests are slowed down. */
export function enabled() {
	return isEnabled;
}

/** Turns slowing down GET requests on or off. */
export function setEnabled(value: boolean) {
	isEnabled = value;
}

/** Waits before a GET request is handled while the switch is on. Mutations and the dev tools' own requests are never delayed. */
export async function delay(request: Request) {
	if (!isEnabled || !isReadRequest(request)) return;

	await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
}

function isReadRequest(request: Request) {
	if (request.method !== "GET" && request.method !== "HEAD") return false;

	return !new URL(request.url).pathname.startsWith(DEV_TOOLS_PATH_PREFIX);
}
