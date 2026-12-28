import type { Accessor } from "solid-js";
import { useMediaQuery } from "./useMediaQuery";

export function usePrefersReducedMotion(): Accessor<boolean> {
	return useMediaQuery("(prefers-reduced-motion: reduce)");
}
