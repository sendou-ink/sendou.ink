// twin-of: useMediaQuery.ts@636f4c1df26b
import type { Accessor } from "solid-js";
import { useExternalStore } from "./useExternalStore";

/** Whether the media `query` matches. `serverValue` on the server and the hydration render. */
export function useMediaQuery(
	query: string,
	serverValue = false,
): Accessor<boolean> {
	return useExternalStore(
		(listener) => {
			const mediaQueryList = window.matchMedia(query);
			mediaQueryList.addEventListener("change", listener);

			return () => mediaQueryList.removeEventListener("change", listener);
		},
		() => window.matchMedia(query).matches,
		() => serverValue,
	);
}
