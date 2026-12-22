import { revalidate } from "@solidjs/router";
import { type Accessor, onHydrationEnd, onSettled } from "solid-js";
import { localTimeZone } from "~/utils/dates";
import { writeViewerTimezoneCookie } from "./timezone-cookie";

let hasRevalidated = false;

/**
 * Loads the page's data again, once after hydration, when the server rendered it for a logged-in
 * viewer in another timezone than the browser's: the cookie was missing (falling back to UTC) or
 * held the zone of before a timezone change. Both arguments are accessors.
 */
export function useRevalidateOnStaleTimezone(args: {
	isLoggedIn: Accessor<boolean>;
	serverTimezone: Accessor<string | null | undefined>;
}) {
	onSettled(() => {
		if (
			hasRevalidated ||
			!args.isLoggedIn() ||
			args.serverTimezone() === localTimeZone()
		) {
			return;
		}

		hasRevalidated = true;
		// lazy boundaries still hydrate after this settles, and data going pending under one loses its server markup
		onHydrationEnd(() => {
			void writeViewerTimezoneCookie().then(() => revalidate());
		});
	});
}
