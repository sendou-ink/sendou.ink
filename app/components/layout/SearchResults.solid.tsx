// twin-of: SearchResults.tsx@c21a19e9e7b6
/** Result list chrome (list box, items, empty state) shared by the global search and its weapon sub-view. */

import type { JSX } from "@solidjs/web";
import { children, createContext, onSettled, useContext } from "solid-js";
import {
	type FocusMove,
	focusMoveForKey,
	rovingFocusIndex,
} from "~/utils/roving-focus";
import styles from "./SearchResults.module.css";

const ListBoxContext = createContext<{
	onAction?: (key: string) => void;
}>({});

export function SearchResultsListBox(props: {
	class?: string;
	ref?: (element: HTMLDivElement) => void;
	children: JSX.Element;
	onAction?: (key: string) => void;
	renderEmptyState?: () => JSX.Element;
	/** Move focus to the first option when the list mounts. */
	autoFocus?: "first";
	"aria-label"?: string;
	selectionMode?: "single" | "none";
}) {
	let element!: HTMLDivElement;

	const options = () => [
		...element.querySelectorAll<HTMLElement>('[role="option"]'),
	];

	const moveFocus = (move: FocusMove) => {
		const elements = options();
		if (elements.length === 0) return;

		const activeIndex = elements.indexOf(document.activeElement as HTMLElement);
		elements[
			rovingFocusIndex(move, activeIndex, elements.length, { wrap: false })
		].focus();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		const move = focusMoveForKey(event.key);
		if (!move) return;
		event.preventDefault();
		moveFocus(move);
	};

	onSettled(() => {
		if (props.autoFocus !== "first") return;

		// the parent dialog isn't open yet when the list mounts, so a plain focus would scroll the page to it
		element
			.querySelector<HTMLElement>('[role="option"]')
			?.focus({ preventScroll: true });
	});

	return (
		<div
			ref={(el) => {
				element = el;
				props.ref?.(el);
			}}
			role="listbox"
			aria-label={props["aria-label"]}
			data-selection-mode={props.selectionMode}
			tabindex={0}
			class={[styles.listBox, props.class]}
			onKeyDown={onKeyDown}
			onFocus={(event) => {
				if (event.target === event.currentTarget) {
					moveFocus("first");
				}
			}}
		>
			<ListBoxContext
				value={{ onAction: (key: string) => props.onAction?.(key) }}
			>
				<ListBoxItems renderEmptyState={props.renderEmptyState}>
					{props.children}
				</ListBoxItems>
			</ListBoxContext>
		</div>
	);
}

// resolves the items inside the context so they can reach `onAction`
function ListBoxItems(props: {
	children: JSX.Element;
	renderEmptyState?: () => JSX.Element;
}) {
	const items = children(() => props.children);

	return (
		<>{items.toArray().length === 0 ? props.renderEmptyState?.() : items()}</>
	);
}

export function SearchResultsEmptyState(props: { children: JSX.Element }) {
	return <div class={styles.emptyState}>{props.children}</div>;
}

export function SearchResultsItem(props: {
	id: string;
	href?: string;
	textValue?: string;
	children: JSX.Element;
}) {
	const listBox = useContext(ListBoxContext);

	const onClick = () => listBox.onAction?.(props.id);

	return (
		<>
			{props.href ? (
				<a
					href={props.href}
					role="option"
					tabindex={-1}
					class={styles.listBoxItem}
					aria-label={props.textValue}
					onClick={onClick}
				>
					{props.children}
				</a>
			) : (
				// biome-ignore lint/a11y/useFocusableInteractive: focusable through `tabindex`, which the rule does not read in lowercase
				<div
					role="option"
					tabindex={-1}
					class={styles.listBoxItem}
					aria-label={props.textValue}
					onClick={onClick}
					onKeyDown={(event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							listBox.onAction?.(props.id);
						}
					}}
				>
					{props.children}
				</div>
			)}
		</>
	);
}

/** the icon + texts row inside one result */
export function SearchResultsItemRow(props: { children: JSX.Element }) {
	return <div class={styles.resultItem}>{props.children}</div>;
}

export function SearchResultsItemName(props: { children: JSX.Element }) {
	return <span class="truncate">{props.children}</span>;
}
