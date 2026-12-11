/**
 * The time a server render used, carried to the client for its hydration: text derived from "now" (a
 * countdown, "x minutes ago") then hydrates to exactly what the server rendered, and moves on to the real
 * clock once it updates after hydration. Hydration keeps the server's text without comparing (as React's
 * `suppressHydrationWarning` did) but remembers the client's value as written, so a value computed from a
 * later clock would never be written if it stayed the same afterwards.
 */
import {
	getHydrationWriter,
	getRequestEvent,
	isServer,
	takeHydrationValue,
} from "@solidjs/web";
import { isHydrating } from "solid-js";

const HYDRATION_KEY = "sendou:render-time";

declare module "@solidjs/web" {
	interface RequestEventLocals {
		/** When the document render started reading the clock, see `render-time.solid.ts`. */
		renderTime?: number;
	}
}

// browser only: the page's server render time, taken once from the hydration data
let serverRenderTime: number | undefined;

/** `Date.now()`, except on the server and while hydrating: the server render's fixed time. */
export function renderTimeNow(): number {
	if (isServer) return serverTimeOfRequest();
	if (!isHydrating()) return Date.now();

	serverRenderTime ??= takeServerRenderTime();
	return serverRenderTime ?? Date.now();
}

function serverTimeOfRequest() {
	const event = getRequestEvent();
	if (!event) return Date.now();

	if (event.locals.renderTime === undefined) {
		event.locals.renderTime = Date.now();
	}
	getHydrationWriter()?.write(HYDRATION_KEY, event.locals.renderTime);

	return event.locals.renderTime;
}

function takeServerRenderTime() {
	const taken = takeHydrationValue<number>(HYDRATION_KEY);

	return taken?.status === "resolved" ? taken.value : undefined;
}
