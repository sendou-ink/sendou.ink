/**
 * A tab left open across a deploy runs the previous build's client. The server refuses its server function
 * calls as another build's (a 409 for a mutation stamped with the old build id, a 404 for a function the new
 * build doesn't have), both marked with the `X-Server-Function-Unknown` header. The server function response
 * handler reports them here and `useReloadOnNewDeploy` loads the page again onto the new build.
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
