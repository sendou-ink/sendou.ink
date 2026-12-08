// twin-of: usePrefersReducedMotion.ts@823bef20ca0e
import type { Accessor } from "solid-js";
import { useMediaQuery } from "./useMediaQuery";

/** `prefers-reduced-motion` media query; `false` on the server and the hydration render. */
export function usePrefersReducedMotion(): Accessor<boolean> {
	return useMediaQuery("(prefers-reduced-motion: reduce)");
}
