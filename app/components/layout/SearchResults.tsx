/** Result list chrome (list box, items, empty state) shared by the global search and its weapon sub-view. */

import clsx from "clsx";
import * as React from "react";
import { Link } from "react-router";
import { Spinner } from "~/components/elements/Spinner";
import {
	type FocusMove,
	focusMoveForKey,
	rovingFocusIndex,
} from "~/utils/roving-focus";
import styles from "./SearchResults.module.css";

const ListBoxContext = React.createContext<{
	onAction?: (key: string) => void;
	pendingKey?: string | null;
}>({});

export function SearchResultsListBox({
	className,
	ref,
	children,
	onAction,
	renderEmptyState,
	autoFocus,
	"aria-label": ariaLabel,
	selectionMode,
	onArrowUpFromFirst,
	pendingKey,
}: {
	className?: string;
	ref?: React.Ref<HTMLDivElement>;
	children: React.ReactNode;
	onAction?: (key: string) => void;
	renderEmptyState?: () => React.ReactNode;
	/** Move focus to the first option when the list mounts. */
	autoFocus?: "first";
	"aria-label"?: string;
	selectionMode?: "single" | "none";
	/** ArrowUp on the first option, e.g. to hand focus back to the search input above the list. */
	onArrowUpFromFirst?: () => void;
	/** The option whose page is loading, it shows a spinner. */
	pendingKey?: string | null;
}) {
	const localRef = React.useRef<HTMLDivElement | null>(null);

	const options = () => [
		...(localRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ??
			[]),
	];

	const moveFocus = (move: FocusMove) => {
		const elements = options();
		if (elements.length === 0) return;

		const activeIndex = elements.indexOf(document.activeElement as HTMLElement);
		if (move === "previous" && activeIndex === 0 && onArrowUpFromFirst) {
			onArrowUpFromFirst();
			return;
		}
		elements[
			rovingFocusIndex(move, activeIndex, elements.length, { wrap: false })
		].focus();
	};

	const onKeyDown = (event: React.KeyboardEvent) => {
		const move = focusMoveForKey(event.key);
		if (!move) return;
		event.preventDefault();
		moveFocus(move);
	};

	const isEmpty = React.Children.count(children) === 0;

	return (
		<div
			ref={(element) => {
				localRef.current = element;
				if (typeof ref === "function") {
					ref(element);
				} else if (ref) {
					ref.current = element;
				}
				// a tap keeps the focus in the search field, and with it the phone's keyboard
				if (element && autoFocus === "first" && !isTextFieldFocused()) {
					// the parent dialog isn't open yet when this ref attaches, so a plain focus would scroll the page to it
					element
						.querySelector<HTMLElement>('[role="option"]')
						?.focus({ preventScroll: true });
				}
			}}
			role="listbox"
			aria-label={ariaLabel}
			data-selection-mode={selectionMode}
			tabIndex={0}
			className={clsx(styles.listBox, className)}
			onKeyDown={onKeyDown}
			onFocus={(event) => {
				if (event.target === event.currentTarget) {
					moveFocus("first");
				}
			}}
		>
			<ListBoxContext value={{ onAction, pendingKey }}>
				{isEmpty ? renderEmptyState?.() : children}
			</ListBoxContext>
		</div>
	);
}

export function SearchResultsEmptyState({
	children,
}: {
	children: React.ReactNode;
}) {
	return <div className={styles.emptyState}>{children}</div>;
}

export function SearchResultsItem({
	id,
	href,
	textValue,
	children,
}: {
	id: string;
	href?: string;
	textValue?: string;
	children: React.ReactNode;
}) {
	const { onAction, pendingKey } = React.use(ListBoxContext);
	const isPending = pendingKey === id;

	const sharedProps = {
		role: "option",
		tabIndex: -1,
		className: styles.listBoxItem,
		"aria-label": textValue,
		"aria-busy": isPending || undefined,
		onClick: () => onAction?.(id),
		// keeps the focus in the search field, so a phone's keyboard stays up while the picked page loads
		onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
		onKeyDown: href
			? undefined
			: (event: React.KeyboardEvent) => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						onAction?.(id);
					}
				},
	};

	const content = (
		<>
			{children}
			{isPending ? <Spinner className={styles.pendingSpinner} /> : null}
		</>
	);

	if (href) {
		return (
			<Link to={href} {...sharedProps}>
				{content}
			</Link>
		);
	}

	return <div {...sharedProps}>{content}</div>;
}

/** the icon + texts row inside one result */
export function SearchResultsItemRow({
	children,
}: {
	children: React.ReactNode;
}) {
	return <div className={styles.resultItem}>{children}</div>;
}

export function SearchResultsItemName({
	children,
}: {
	children: React.ReactNode;
}) {
	return <span className="truncate">{children}</span>;
}

function isTextFieldFocused() {
	return document.activeElement instanceof HTMLInputElement;
}
