import * as React from "react";
import { useRevalidator } from "react-router";
import { localTimeZone } from "~/utils/dates";
import { writeViewerTimezoneCookie } from "./timezone-cookie";

let hasRevalidated = false;

/**
 * Loads the page's data again, once after hydration, when the server rendered it for a logged-in
 * viewer in another timezone than the browser's: the cookie was missing (falling back to UTC) or
 * held the zone of before a timezone change.
 */
export function useRevalidateOnStaleTimezone({
	isLoggedIn,
	serverTimezone,
}: {
	isLoggedIn: boolean;
	serverTimezone: string | null | undefined;
}) {
	const revalidator = useRevalidator();

	React.useEffect(() => {
		if (hasRevalidated || !isLoggedIn || serverTimezone === localTimeZone()) {
			return;
		}

		hasRevalidated = true;
		void writeViewerTimezoneCookie().then(() => revalidator.revalidate());
	}, []);
}
