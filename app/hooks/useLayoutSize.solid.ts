// twin-of: useLayoutSize.ts@d3473e972f73
import { type Accessor, createMemo } from "solid-js";
import { useMediaQuery } from "./useMediaQuery";

/** Below this the mobile tab bar layout applies; keep in sync with the `600px` media queries of the layout CSS. */
export const MOBILE_LAYOUT_QUERY = "(width < 600px)";
/** From this the side navs are always shown; keep in sync with the `1100px` media queries of the layout CSS. */
export const DESKTOP_LAYOUT_QUERY = "(width >= 1100px)";

export type LayoutSize = "mobile" | "tablet" | "desktop";

/** Which of the three site layouts the viewport is in. `"desktop"` on the server and the hydration render. */
export function useLayoutSize(): Accessor<LayoutSize> {
	const isMobile = useMediaQuery(MOBILE_LAYOUT_QUERY);
	const isDesktop = useMediaQuery(DESKTOP_LAYOUT_QUERY, true);

	return createMemo(() => {
		if (isMobile()) return "mobile";
		if (isDesktop()) return "desktop";
		return "tablet";
	});
}
