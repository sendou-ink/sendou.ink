import * as React from "react";
import { useLocation } from "react-router";
import { PAGE_VIEW_HEADER } from "./analytics-constants";

/** Reports a view of the page to the server (`pageViewMiddleware`) on load and whenever the path changes. Search param changes and revalidations aren't views. */
export function usePageViewReporting() {
	const { pathname } = useLocation();

	React.useEffect(() => {
		fetch(pathname, {
			headers: { [PAGE_VIEW_HEADER]: "1" },
			keepalive: true,
		}).catch(() => {});
	}, [pathname]);
}
