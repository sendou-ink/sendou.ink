import { isServer } from "@solidjs/web";
import { type Accessor, createSignal, isHydrating, onSettled } from "solid-js";

/** Whether the media `query` matches. `serverValue` on the server and the hydration render. */
export function useMediaQuery(
	query: string,
	serverValue = false,
): Accessor<boolean> {
	const [matches, setMatches] = createSignal(
		isServer || isHydrating() ? serverValue : window.matchMedia(query).matches,
	);

	onSettled(() => {
		const mediaQueryList = window.matchMedia(query);
		const onChange = () => setMatches(mediaQueryList.matches);
		onChange();
		mediaQueryList.addEventListener("change", onChange);

		return () => mediaQueryList.removeEventListener("change", onChange);
	});

	return matches;
}
