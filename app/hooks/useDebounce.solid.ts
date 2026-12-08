// twin-of: useDebounce.ts@4905b50af7fa
import { createEffect } from "solid-js";

/** Runs `fn` once `ms` has elapsed without what `deps` reads changing. */
export function useDebounce(fn: () => void, ms: number, deps: () => unknown) {
	createEffect(deps, () => {
		const timeout = setTimeout(fn, ms);
		return () => clearTimeout(timeout);
	});
}
