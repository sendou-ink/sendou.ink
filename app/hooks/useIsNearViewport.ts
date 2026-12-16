import { type Accessor, createEffect, createSignal } from "solid-js";

const NEAR_VIEWPORT_MARGIN = "300px";

const onChangeByElement = new Map<Element, (isNear: boolean) => void>();
let sharedObserver: IntersectionObserver | null = null;

/**
 * Whether the element `element()` returns is on screen or within a few hundred pixels of it, `false` until
 * first measured, for hidden elements and on the server. One observer is shared by every caller, so it is
 * cheap to use on long lists.
 */
export function useIsNearViewport(
	element: Accessor<Element | null | undefined>,
): Accessor<boolean> {
	const [isNear, setIsNear] = createSignal(false);

	createEffect(element, (observed) => {
		if (!observed) return;

		const observer = getSharedObserver();
		onChangeByElement.set(observed, setIsNear);
		observer.observe(observed);

		return () => {
			onChangeByElement.delete(observed);
			observer.unobserve(observed);
		};
	});

	return isNear;
}

function getSharedObserver() {
	sharedObserver ??= new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				onChangeByElement.get(entry.target)?.(entry.isIntersecting);
			}
		},
		{ rootMargin: NEAR_VIEWPORT_MARGIN },
	);

	return sharedObserver;
}
