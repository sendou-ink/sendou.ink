// twin-of: react.ts@cd41e970fcdb
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	onSettled,
} from "solid-js";
import { type VirtualItem, VirtualizerCore } from "./core";

/**
 * Thin Solid adapter for `VirtualizerCore`: subscribes to the scroll
 * container's scroll and resize, measures rows through `measureElement` refs
 * and updates `items` when the visible window changes.
 *
 * Render the returned `items()` absolutely positioned (translated by
 * `item.start`) inside a relatively positioned filler div of `totalSize()`
 * height, which is the scroll container's only child. `measureElement` is
 * called while rendering a row (it owns the row's measuring), with an
 * accessor of the row's current index: `ref={virtualizer.measureElement(() => item().index)}`.
 *
 * A row above the scroll position changing size (measured for the first time,
 * an image in it loading) shifts the scroll position by the same amount, so
 * the rows in view stay where they are.
 */
export function useVirtualizer(options: {
	count: Accessor<number>;
	scrollRef: Accessor<HTMLElement | undefined>;
	estimatedSize: number;
	gap?: number;
	overscan?: number;
}) {
	const core = new VirtualizerCore({
		count: 0,
		estimatedSize: options.estimatedSize,
		gap: options.gap,
		overscan: options.overscan,
	});

	const [version, setVersion] = createSignal(0);
	const rerender = () => setVersion((tick) => tick + 1);
	let viewport = { scrollTop: 0, height: 0 };
	let renderedWindow = { first: -1, last: -1, totalSize: 0 };

	const snapshot = createMemo(() => {
		version();
		core.setCount(options.count());

		const items = core.range(viewport.scrollTop, viewport.height);
		const totalSize = core.totalSize();
		renderedWindow = { ...windowOf(items), totalSize };

		return { items, totalSize };
	});

	onSettled(() => {
		const container = options.scrollRef();
		if (!container) return;

		// scrolling re-renders only when a row enters or leaves the window, not
		// on every scrolled pixel
		const syncViewport = () => {
			const next = {
				scrollTop: container.scrollTop,
				height: container.clientHeight,
			};
			if (
				next.scrollTop === viewport.scrollTop &&
				next.height === viewport.height
			) {
				return;
			}
			viewport = next;

			const nextWindow = windowOf(core.range(next.scrollTop, next.height));
			if (
				nextWindow.first === renderedWindow.first &&
				nextWindow.last === renderedWindow.last &&
				core.totalSize() === renderedWindow.totalSize
			) {
				return;
			}
			rerender();
		};

		syncViewport();
		container.addEventListener("scroll", syncViewport, { passive: true });
		const viewportObserver = new ResizeObserver(syncViewport);
		viewportObserver.observe(container);

		return () => {
			container.removeEventListener("scroll", syncViewport);
			viewportObserver.disconnect();
		};
	});

	let pendingScrollAdjustment = 0;
	const measure = (index: number, size: number) => {
		const previousSize = core.sizeOf(index);
		if (!core.measure(index, size)) return false;

		const container = options.scrollRef();
		if (
			container &&
			core.startOf(index) < container.scrollTop + pendingScrollAdjustment
		) {
			pendingScrollAdjustment += size - previousSize;
		}
		return true;
	};

	createEffect(snapshot, () => {
		const adjustment = pendingScrollAdjustment;
		const container = options.scrollRef();
		if (adjustment === 0 || !container) return;

		pendingScrollAdjustment = 0;
		container.scrollTop += adjustment;
	});

	const indexByElement = new WeakMap<Element, number>();
	let rowObserver: ResizeObserver | null = null;
	const resizeObserver = () => {
		rowObserver ??= new ResizeObserver((entries) => {
			let changed = false;
			for (const entry of entries) {
				const index = indexByElement.get(entry.target);
				if (index === undefined || !isLaidOut(entry.target)) continue;
				const size = (entry.target as HTMLElement).offsetHeight;
				if (measure(index, size)) changed = true;
			}
			if (changed) rerender();
		});
		return rowObserver;
	};
	onSettled(() => () => rowObserver?.disconnect());

	const measureElement = (index: Accessor<number>) => {
		let element: HTMLElement | undefined;

		createEffect(index, (currentIndex) => {
			if (!element) return;

			indexByElement.set(element, currentIndex);
			if (isLaidOut(element) && measure(currentIndex, element.offsetHeight)) {
				rerender();
			}
		});

		onSettled(() => {
			const observed = element;
			if (!observed) return;

			resizeObserver().observe(observed);
			return () => {
				resizeObserver().unobserve(observed);
				indexByElement.delete(observed);
			};
		});

		return (el: HTMLElement) => {
			element = el;
		};
	};

	return {
		totalSize: () => snapshot().totalSize,
		items: () => snapshot().items,
		measureElement,
		startOf: (index: number) => core.startOf(index),
	};
}

// a row inside a `display: none` ancestor measures 0, which would pull every
// row into the window one overscan at a time
function isLaidOut(element: Element) {
	return element.getClientRects().length > 0;
}

function windowOf(items: VirtualItem[]) {
	return {
		first: items[0]?.index ?? -1,
		last: items.at(-1)?.index ?? -1,
	};
}
