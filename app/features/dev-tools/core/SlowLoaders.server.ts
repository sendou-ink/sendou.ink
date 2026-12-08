/**
 * The dev tools' "Slow loaders" switch: while it's on, every loader request (a page load, a client
 * navigation's or revalidation's data request, a resource route) waits {@link DELAY_MS} before it's
 * handled, for seeing pending states and what a slow connection to the server looks like.
 * Held in memory, so a server restart turns it off.
 */

const DELAY_MS = 2500;
const DEV_TOOLS_PATH_PREFIX = "/dev/";

let isEnabled = false;

/** Whether loader requests are slowed down. */
export function enabled() {
	return isEnabled;
}

/** Turns slowing down loader requests on or off. */
export function setEnabled(value: boolean) {
	isEnabled = value;
}

/** Waits before a loader request is handled while the switch is on. Actions and the dev tools' own requests are never delayed. */
export async function delay(request: Request) {
	if (!isEnabled || !isLoaderRequest(request)) return;

	await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
}

function isLoaderRequest(request: Request) {
	if (request.method !== "GET" && request.method !== "HEAD") return false;

	return !new URL(request.url).pathname.startsWith(DEV_TOOLS_PATH_PREFIX);
}
