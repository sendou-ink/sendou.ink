import { dynamic, type JSX } from "@solidjs/web";
import {
	children,
	createEffect,
	createMemo,
	createSignal,
	For,
	merge,
} from "solid-js";
import { isDeepEqual } from "~/utils/deep-equal";
import { whenAttached } from "~/utils/when-attached";

interface MasonryProps {
	children: JSX.Element;
	columnsCount?: number;
	gutter?: string;
	class?: string;
	style?: JSX.CSSProperties;
	containerTag?: string;
	itemTag?: string;
	itemStyle?: JSX.CSSProperties;
	sequential?: boolean;
}

interface Distribution {
	items: JSX.Element[];
	columnsCount: number;
	columns: number[][];
}

/**
 * Lays its children out in `columnsCount` columns: first round robin, then (unless `sequential`) once they are
 * measured after a change, each to the shortest column so far. Stays round robin when images are still loading at that point.
 */
export function Masonry(props: MasonryProps) {
	const merged = merge(
		{
			columnsCount: 3,
			gutter: "0",
			containerTag: "div",
			itemTag: "div",
			sequential: false,
		},
		props,
	);
	const resolved = children(() => props.children);
	const items = createMemo(() =>
		resolved.toArray().filter((child) => Boolean(child)),
	);
	const Container = dynamic(() => merged.containerTag);
	const Item = dynamic(() => merged.itemTag);
	const itemElements = new Map<number, HTMLDivElement>();
	const [distribution, setDistribution] = createSignal<Distribution | null>(
		null,
	);

	const columns = () => {
		const current = distribution();
		if (
			current &&
			current.items === items() &&
			current.columnsCount === merged.columnsCount
		) {
			return current.columns;
		}

		return equalCountColumns(items().length, merged.columnsCount);
	};

	// measured after the round robin layout of the change is on screen
	createEffect(
		() => ({
			items: items(),
			columnsCount: merged.columnsCount,
			sequential: merged.sequential,
		}),
		({ items: currentItems, columnsCount, sequential }) => {
			if (sequential || currentItems.length === 0) return;

			return whenAttached(
				() => itemElements.get(0),
				() => {
					const elements = currentItems.map((_, index) =>
						itemElements.get(index),
					);
					// an image has no height before it has loaded
					if (!elements.every(hasLoadedImages)) return;

					const heights = elements.map(
						(element) => element?.getBoundingClientRect().height,
					);
					if (!heights.every(Boolean)) return;

					const columnHeights = Array<number>(columnsCount).fill(0);
					const distributed: number[][] = Array.from(
						{ length: columnsCount },
						() => [],
					);
					for (const [index, height] of heights.entries()) {
						const minHeightColumnIndex = columnHeights.indexOf(
							Math.min(...columnHeights),
						);
						columnHeights[minHeightColumnIndex] += height!;
						distributed[minHeightColumnIndex].push(index);
					}

					// already laid out so, e.g. one column
					if (
						isDeepEqual(
							distributed,
							equalCountColumns(currentItems.length, columnsCount),
						)
					) {
						return;
					}

					setDistribution({
						items: currentItems,
						columnsCount,
						columns: distributed,
					});
				},
			);
		},
	);

	return (
		<Container
			style={{
				display: "flex",
				"flex-direction": "row",
				"justify-content": "center",
				"align-content": "stretch",
				"box-sizing": "border-box",
				width: "100%",
				gap: merged.gutter,
				...props.style,
			}}
			class={props.class}
		>
			<For each={columns()}>
				{(column) => (
					<Item
						style={{
							display: "flex",
							"flex-direction": "column",
							"justify-content": "flex-start",
							"align-content": "stretch",
							flex: "1",
							width: "0",
							gap: merged.gutter,
							...props.itemStyle,
						}}
					>
						<For each={column}>
							{(index) => (
								<div
									style={{ display: "flex", "justify-content": "stretch" }}
									ref={(element) => itemElements.set(index, element)}
								>
									{items()[index]}
								</div>
							)}
						</For>
					</Item>
				)}
			</For>
		</Container>
	);
}

function hasLoadedImages(element: HTMLElement | undefined) {
	return [...(element?.querySelectorAll("img") ?? [])].every(
		(image) => image.complete,
	);
}

function equalCountColumns(itemCount: number, columnsCount: number) {
	const columns: number[][] = Array.from({ length: columnsCount }, () => []);
	for (let index = 0; index < itemCount; index++) {
		columns[index % columnsCount].push(index);
	}

	return columns;
}
