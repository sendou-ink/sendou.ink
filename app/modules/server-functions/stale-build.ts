/**
 * A tab left open across a deploy runs the previous build's client. The server answers its calls of a function the
 * new build doesn't have with a 404 marked with the `X-Server-Function-Unknown` header. The server function response
 * handler reports it here and `useReloadOnNewDeploy` loads the page again onto the new build.
 */
import { UNKNOWN_HEADER } from "@solidjs/web/server-functions";
import { createSignal } from "solid-js";

const [isStale, setIsStale] = createSignal(false, { ownedWrite: true });

/** Whether the server refused a server function call of this client as an older build's. */
export const staleBuild = isStale;

/** Marks the client stale when the server refused the call that got this response as another build's. */
export function reportIfStaleBuild(response: Response) {
	if (response.headers.has(UNKNOWN_HEADER)) setIsStale(true);
}
