// twin-of: useElementSize.ts@a3ec6c0f7415
import { type Accessor, createSignal, onSettled } from "solid-js";

interface ElementSize {
	width: number;
	height: number;
}

/**
 * Content box size of the element `ref` is attached to, rounded to whole pixels and kept up to date as it resizes.
 * `null` until measured, so always on the server and the hydration render.
 *
 * Returns `ref` (a ref callback) and `size` (an accessor).
 */
export function useElementSize<T extends Element>(): {
	ref: (element: T) => void;
	size: Accessor<ElementSize | null>;
} {
	const [size, setSize] = createSignal<ElementSize | null>(null, {
		equals: (prev, next) =>
			prev?.width === next?.width && prev?.height === next?.height,
	});

	let observer: ResizeObserver | undefined;
	let observed: T | undefined;

	onSettled(() => () => observer?.disconnect());

	const ref = (element: T) => {
		observer ??= new ResizeObserver(([entry]) => {
			const width = Math.round(entry.contentRect.width);
			const height = Math.round(entry.contentRect.height);
			if (width > 0 && height > 0) setSize({ width, height });
		});
		if (observed) observer.unobserve(observed);
		observed = element;
		observer.observe(element);
	};

	return { ref, size };
}
