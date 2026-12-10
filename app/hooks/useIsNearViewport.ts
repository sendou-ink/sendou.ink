import * as React from "react";

const NEAR_VIEWPORT_MARGIN = "300px";

const onChangeByElement = new Map<Element, (isNear: boolean) => void>();
let sharedObserver: IntersectionObserver | null = null;

/**
 * Whether the element is on screen or within a few hundred pixels of it, `false` until first measured and
 * for hidden elements. One observer is shared by every caller, so it is cheap to use on long lists.
 */
export function useIsNearViewport(element: Element | null) {
	const [isNear, setIsNear] = React.useState(false);

	React.useEffect(() => {
		if (!element) return;

		const observer = getSharedObserver();
		onChangeByElement.set(element, setIsNear);
		observer.observe(element);

		return () => {
			onChangeByElement.delete(element);
			observer.unobserve(element);
		};
	}, [element]);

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
