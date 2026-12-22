import { isServer, type JSX } from "@solidjs/web";
import clsx from "clsx";
import {
	type Accessor,
	children,
	createContext,
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	flush,
	onCleanup,
	Show,
	untrack,
	useContext,
} from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { ChevronsUpDown, Search, X } from "~/components/icons/lucide";
import { createSeededSignal } from "~/hooks/seeded-signal";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { type FocusMove, rovingFocusIndex } from "~/utils/roving-focus";
import {
	focusLeftTo,
	isOwnToggle,
	usePopoverTriggerPropsOnceHydrated,
	useShowPopoverOnOpen,
} from "./Popover";
import styles from "./Select.module.css";
import { useFloatingLayer } from "./useFloatingLayer";
import { useScrollIntoView } from "./useScrollIntoView";

export type SelectKey = string | number;

/** How long a type-ahead query keeps collecting characters, like the native select. */
const TYPEAHEAD_RESET_MS = 1000;

const normalizedTextCache = new Map<string, string>();

/** An item, registered with its select (and section) while rendering, also while it is filtered out. */
interface ItemEntry {
	id: () => SelectKey;
	textValue: () => string;
	disabled: () => boolean;
	visible: () => boolean;
	/** Creates the item's content anew, for the trigger to show the selection. */
	content: () => JSX.Element;
}

interface SelectContextValue {
	registerItem: (entry: ItemEntry) => () => void;
	select: (key: SelectKey) => void;
	focusedKey: Accessor<SelectKey | null>;
	setFocusedKey: (key: SelectKey | null) => void;
	optionIdFor: (key: SelectKey) => string;
	elementEntries: WeakMap<Element, ItemEntry>;
	open: Accessor<boolean>;
	selectedKey: Accessor<SelectKey | null>;
	disabledKeys: Accessor<Set<SelectKey> | undefined>;
	matches: (textValue: string) => boolean;
	/** Changes whenever an item registers or unregisters. */
	itemsVersion: Accessor<number>;
}

const SelectContext = createContext<SelectContextValue>();
const SelectSectionContext = createContext<{
	add: (entry: ItemEntry) => () => void;
} | null>(null);

type AriaInvalid = boolean | "true" | "false" | "grammar" | "spelling";

/** Ties the trigger to an outside label and to the error and help texts of the field it belongs to. */
export interface SelectFieldAriaProps {
	"aria-labelledby"?: string;
	"aria-describedby"?: string;
	"aria-invalid"?: AriaInvalid;
	"aria-errormessage"?: string;
}

export interface SendouSelectProps<T extends object>
	extends SelectFieldAriaProps {
	/** Id of the trigger button, for an outside `<label for>`. */
	id?: string;
	label?: string;
	/** Renders a required marker next to the label. */
	labelRequired?: boolean;
	placeholder?: string;
	selectedKey?: SelectKey | null;
	defaultSelectedKey?: SelectKey | null;
	onSelectionChange?: (key: SelectKey | null) => void;
	onOpenChange?: (isOpen: boolean) => void;
	clearable?: boolean;
	disabledKeys?: SelectKey[];
	isDisabled?: boolean;
	isRequired?: boolean;
	/** Submits the selected key with the surrounding form. */
	name?: string;
	"data-testid"?: string;
	"aria-label"?: string;
	class?: string;
	popoverClassName?: string;
	search?: { placeholder?: string; testId?: string; inputClassName?: string };
	/** controlled search input value */
	searchInputValue?: string;
	/** When defined, the caller filters `items` (automatic filtering disabled). */
	onSearchInputChange?: (value: string) => void;
	/** Custom search matcher, replacing the default textValue "contains" filter. */
	filter?: (textValue: string, searchValue: string) => boolean;
	onBlur?: () => void;
	triggerRef?: (element: HTMLButtonElement) => void;
	items?: Iterable<T>;
	children: JSX.Element | ((item: T) => JSX.Element);
}

/**
 * A customizable select component with optional search functionality,
 * rendered through the native popover API and placed by `useFloatingLayer`.
 *
 * Every `SendouSelectItem` is created (and registers itself) while the select renders, but options
 * show only while the popover is open (plus the selected one, so the trigger can show it); the
 * trigger renders the content of the item matching the selection anew, so it is server rendered.
 *
 * @example
 * ```tsx
 * <SendouSelect items={items} search={{ placeholder: "Search for items..." }}>
 *   {(item) => (
 *     <SendouSelectItem id={item.key} textValue={item.name}>
 *       {item.name}
 *     </SendouSelectItem>
 *   )}
 * </SendouSelect>
 * ```
 */
export function SendouSelect<T extends object>(props: SendouSelectProps<T>) {
	const { t } = useTranslation(["common"]);
	const uid = createUniqueId();
	const popoverId = `${uid}-select-popover`;
	const hydratedTriggerAttributes =
		usePopoverTriggerPropsOnceHydrated(popoverId);
	const listboxId = `${uid}-select-listbox`;
	const labelId = () => (props.label ? `${uid}-select-label` : undefined);
	const valueId = `${uid}-select-value`;
	const triggerId = () => props.id ?? `${uid}-select-trigger`;
	const hiddenAriaLabelId = () =>
		props["aria-label"] ? `${uid}-select-aria-label` : undefined;

	const isControlled = () => props.selectedKey !== undefined;
	const [uncontrolledKey, setUncontrolledKey] =
		createSeededSignal<SelectKey | null>(
			() => props.defaultSelectedKey ?? null,
		);
	// a memo: every option reads it, and a caller's prop getter can be costly
	const currentKey = createMemo(() =>
		isControlled() ? (props.selectedKey ?? null) : uncontrolledKey(),
	);

	const isSearchControlled = () => !!props.onSearchInputChange;
	const [uncontrolledSearch, setUncontrolledSearch] = createSignal("");
	const searchValue = () =>
		isSearchControlled()
			? (props.searchInputValue ?? "")
			: uncontrolledSearch();
	const setSearchValue = (value: string) => {
		if (props.onSearchInputChange) {
			props.onSearchInputChange(value);
		} else {
			setUncontrolledSearch(value);
		}
	};

	const [open, setOpenState] = createSignal(false);
	const [chosenFocusedKey, setFocusedKey] = createSignal<SelectKey | null>(
		null,
	);

	const items = new Set<ItemEntry>();
	/** Content of every item ever registered, kept past unregistration so the trigger can render a filtered-out selection. */
	const unregisteredContent = new Map<SelectKey, () => JSX.Element>();
	const [itemsVersion, setItemsVersion] = createSignal(0, {
		ownedWrite: true,
	});
	const elementEntries = new WeakMap<Element, ItemEntry>();
	let typeahead = { query: "", at: 0 };

	let triggerElement: HTMLButtonElement | undefined;
	let popover: HTMLDivElement | undefined;
	let listbox: HTMLDivElement | undefined;
	let searchInput: HTMLInputElement | undefined;

	const onPopoverBeforeToggle = useShowPopoverOnOpen({
		popover: () => popover,
		open,
		onOpen: () => setOpen(true),
	});
	useScrollIntoView(open, () => triggerElement ?? null);
	useFloatingLayer({
		isOpen: open,
		floating: () => popover,
		getAnchor: () => triggerElement ?? null,
	});

	const commitSelection = (key: SelectKey | null) => {
		if (!isControlled()) {
			setUncontrolledKey(key);
		}
		props.onSelectionChange?.(key);
		setOpen(false);
		triggerElement?.focus();
	};

	function setOpen(next: boolean) {
		if (!next) {
			popover?.hidePopover();
			return;
		}
		if (open()) return;
		setOpenState(true);
		props.onOpenChange?.(true);
		setFocusedKey(currentKey());
	}

	const disabledKeys = createMemo(() =>
		props.disabledKeys ? new Set(props.disabledKeys) : undefined,
	);
	const normalizedSearchValue = createMemo(() =>
		normalizeForSearch(searchValue()),
	);
	const matches = (textValue: string) => {
		const value = searchValue();
		if (value === "") return true;
		if (props.filter) return props.filter(textValue, value);
		if (isSearchControlled() || !props.search) return true;
		return normalizeForSearchCached(textValue).includes(
			normalizedSearchValue(),
		);
	};

	/** Keys of the shown, enabled options in list order: the order of `items` when given, else the one they rendered in. */
	// lazy: only a search reads it, not every option registering as the list opens
	const actionableKeys = createMemo(
		() => {
			itemsVersion();
			const keys: SelectKey[] = [];
			for (const entry of items) {
				if (entry.visible() && !entry.disabled()) keys.push(entry.id());
			}
			if (!props.items) return keys;

			const order = new Map(
				[...props.items].map((item, index) => [itemKey(item), index]),
			);
			return keys.sort(
				(a, b) =>
					(order.get(a) ?? Number.POSITIVE_INFINITY) -
					(order.get(b) ?? Number.POSITIVE_INFINITY),
			);
		},
		{ lazy: true },
	);

	// while searching, an actionable item stays focused so Enter commits the top
	// result the moment it appears, also when controlled results arrive without
	// the search value changing
	const focusedKey = createMemo(() => {
		const chosen = chosenFocusedKey();
		const isSearching = open() && !!props.search && searchValue() !== "";
		if (!isSearching) return chosen;

		const keys = actionableKeys();
		return chosen !== null && keys.includes(chosen)
			? chosen
			: (keys[0] ?? null);
	});

	const context: SelectContextValue = {
		registerItem: (entry) => {
			items.add(entry);
			// the server renders once, after the items have registered
			if (!isServer) setItemsVersion((version) => version + 1);
			return () => {
				items.delete(entry);
				unregisteredContent.set(entry.id(), entry.content);
				if (!isServer) setItemsVersion((version) => version + 1);
			};
		},
		select: (key) => commitSelection(key),
		focusedKey,
		setFocusedKey,
		optionIdFor: (key) => `${popoverId}-option-${key}`,
		elementEntries,
		open,
		selectedKey: currentKey,
		disabledKeys,
		matches,
		itemsVersion,
	};

	// created right away (not when first inserted) so the items have registered before the trigger renders the selection
	const options = children(() => (
		<SelectContext value={context}>
			<SelectChildren items={props.items}>{props.children}</SelectChildren>
		</SelectContext>
	));
	const renderedOptions = createMemo(() => options());

	const entryFor = (key: SelectKey) => {
		for (const entry of items) {
			if (entry.id() === key) return entry;
		}
		return undefined;
	};

	/** Creates the content of the selected item; `undefined` when nothing is selected. */
	const selectedContent = createMemo(() => {
		// items of a pending query register once it answers, which the server has no signal for: wait for them
		if (isServer) renderedOptions();
		itemsVersion();
		const key = currentKey();
		if (key === null) return undefined;

		const render = entryFor(key)?.content ?? unregisteredContent.get(key);
		return render ? { render } : undefined;
	});

	/** Keys of the enabled options in DOM order. */
	const orderedKeys = () => {
		if (!listbox) return [];

		const keys: SelectKey[] = [];
		for (const element of listbox.querySelectorAll('[role="option"]')) {
			const entry = elementEntries.get(element);
			if (!entry || entry.disabled()) continue;
			keys.push(entry.id());
		}
		return keys;
	};

	const scrollIntoView = (key: SelectKey | null) => {
		if (key === null) return;
		document
			.getElementById(context.optionIdFor(key))
			?.scrollIntoView({ block: "nearest" });
	};

	/** The selection as the select opened, `null` while closed; a selection made while open keeps the old value. */
	const openedWith = createMemo(
		() => (open() ? { key: currentKey(), search: !!props.search } : null),
		{ equals: (previous, next) => (previous === null) === (next === null) },
	);

	// after positioning, so the selection scrolls into the space the list ends up with
	createEffect(openedWith, (opened) => {
		if (!opened) return;
		if (opened.search) {
			searchInput?.focus();
		} else {
			listbox?.focus();
		}
		scrollIntoView(opened.key);
	});

	const moveFocus = (move: FocusMove) => {
		const keys = orderedKeys();
		if (keys.length === 0) return;

		const current = focusedKey();
		const currentIndex = current === null ? -1 : keys.indexOf(current);
		const targetKey =
			keys[rovingFocusIndex(move, currentIndex, keys.length, { wrap: false })];

		setFocusedKey(targetKey);
		scrollIntoView(targetKey);
	};

	// iOS only brings up the keyboard for a focus inside the tap itself, but the native
	// open is redone a frame later (useShowPopoverOnOpen), so a searchable select opens here
	const onTriggerClick = (event: MouseEvent) => {
		if (!props.search || open()) return;
		event.preventDefault();
		setOpen(true);
		flush();
	};

	const onTriggerKeyDown = (event: KeyboardEvent) => {
		if (event.key === "ArrowDown" || event.key === "ArrowUp") {
			event.preventDefault();
			setOpen(true);
		}
	};

	const onPopoverKeyDown = (event: KeyboardEvent) => {
		if (event.key === "Escape") {
			event.preventDefault();
			setOpen(false);
			triggerElement?.focus();
			return;
		}
		if (event.key === "Tab") {
			triggerElement?.focus();
			setOpen(false);
			return;
		}
		if (event.key === "ArrowDown") {
			event.preventDefault();
			moveFocus("next");
			return;
		}
		if (event.key === "ArrowUp") {
			event.preventDefault();
			moveFocus("previous");
			return;
		}
		if (event.key === "Home" && !props.search) {
			event.preventDefault();
			moveFocus("first");
			return;
		}
		if (event.key === "End" && !props.search) {
			event.preventDefault();
			moveFocus("last");
			return;
		}
		if (
			!props.search &&
			event.key.length === 1 &&
			!event.ctrlKey &&
			!event.metaKey &&
			!event.altKey
		) {
			event.preventDefault();
			typeaheadTo(event.key);
			return;
		}
		if (event.key === "Enter") {
			event.preventDefault();
			const key = focusedKey();
			// visibility is what proves the option is still in the list, the
			// search can have filtered the focused one out from under the user
			const entry = key !== null ? entryFor(key) : undefined;
			if (key !== null && entry?.visible() && !entry.disabled()) {
				commitSelection(key);
			}
		}
	};

	const onPopoverToggle = (event: ToggleEvent) => {
		if (!isOwnToggle(event) || event.newState === "open" || !open()) return;

		setOpenState(false);
		props.onOpenChange?.(false);
		setSearchValue("");
		setFocusedKey(null);
		typeahead = { query: "", at: 0 };
	};

	/** Focuses the next option starting with what was typed, like the native select. */
	const typeaheadTo = (character: string) => {
		const now = Date.now();
		const query =
			now - typeahead.at > TYPEAHEAD_RESET_MS
				? character
				: typeahead.query + character;
		typeahead = { query, at: now };

		// repeating a single character cycles through the options starting with it
		const repeatedCharacter = [...query].every(
			(queryCharacter) => queryCharacter === query[0],
		);
		const needle = normalizeForSearch(repeatedCharacter ? query[0] : query);

		const keys = orderedKeys();
		const current = focusedKey();
		const focusedIndex = current === null ? -1 : keys.indexOf(current);
		const startIndex =
			focusedIndex === -1 ? 0 : focusedIndex + (repeatedCharacter ? 1 : 0);

		for (let offset = 0; offset < keys.length; offset++) {
			const key = keys[(startIndex + offset) % keys.length];
			const textValue = entryFor(key)?.textValue();
			if (textValue && normalizeForSearchCached(textValue).startsWith(needle)) {
				setFocusedKey(key);
				scrollIntoView(key);
				return;
			}
		}
	};

	const visibleItemCount = () => {
		itemsVersion();
		let count = 0;
		for (const entry of items) {
			if (entry.visible()) count++;
		}
		return count;
	};

	// the name says what the select is for and what is picked (or the placeholder
	// unless it repeats the aria-label), so a row of selects can be told apart
	const triggerLabelledBy = () => {
		const nameIds = [
			labelId(),
			props["aria-labelledby"],
			hiddenAriaLabelId(),
		].filter((nameId) => nameId !== undefined);
		const valueAddsToName =
			selectedContent() !== undefined ||
			(props.placeholder !== undefined &&
				props.placeholder !== props["aria-label"]);
		if (nameIds.length > 0 && valueAddsToName) {
			nameIds.push(valueId);
		}
		return nameIds.length > 0 ? nameIds.join(" ") : undefined;
	};

	const activeDescendant = () => {
		const key = focusedKey();
		return open() && key !== null ? context.optionIdFor(key) : undefined;
	};

	return (
		<div
			class={[props.class, styles.select]}
			data-testid={props["data-testid"]}
			onFocusOut={(event) => {
				const next = event.relatedTarget;
				if (next instanceof Node && event.currentTarget.contains(next)) return;
				if (focusLeftTo(event, [event.currentTarget])) {
					setOpen(false);
				}
				props.onBlur?.();
			}}
		>
			{props.label ? (
				<label class={styles.label} id={labelId()} for={triggerId()}>
					{props.label}
					{props.labelRequired ? <span class="text-error"> *</span> : null}
				</label>
			) : null}
			{hiddenAriaLabelId() ? (
				<span id={hiddenAriaLabelId()} hidden>
					{props["aria-label"]}
				</span>
			) : null}
			<button
				type="button"
				id={triggerId()}
				class={styles.button}
				ref={(element) => {
					triggerElement = element;
					props.triggerRef?.(element);
				}}
				disabled={props.isDisabled}
				aria-haspopup="listbox"
				aria-expanded={open() ? "true" : "false"}
				aria-labelledby={triggerLabelledBy()}
				aria-describedby={props["aria-describedby"]}
				aria-invalid={ariaInvalid(props["aria-invalid"])}
				aria-errormessage={props["aria-errormessage"]}
				data-required={props.isRequired ? "true" : undefined}
				popovertarget={hydratedTriggerAttributes.popovertarget}
				form={hydratedTriggerAttributes.form}
				onClick={onTriggerClick}
				onKeyDown={onTriggerKeyDown}
			>
				<span
					id={valueId}
					class={[styles.selectValue, "truncate"]}
					data-placeholder={
						selectedContent() === undefined ? "true" : undefined
					}
				>
					<Show when={selectedContent()} keyed fallback={props.placeholder}>
						{(content) => <>{content.render()}</>}
					</Show>
				</span>
				<span aria-hidden="true">
					<ChevronsUpDown class={styles.icon} />
				</span>
			</button>
			{props.clearable && currentKey() !== null ? (
				<SendouButton
					variant="minimal-destructive"
					size="miniscule"
					icon={<X />}
					onClick={() => commitSelection(null)}
					class={styles.clearButton}
				>
					Clear
				</SendouButton>
			) : null}
			{props.name ? (
				<input
					type="hidden"
					name={props.name}
					value={String(currentKey() ?? "")}
				/>
			) : null}
			{/* biome-ignore lint/a11y/noStaticElementInteractions: keydown steers the listbox inside */}
			<div
				ref={popover}
				id={popoverId}
				popover="auto"
				class={[styles.popover, props.popoverClassName]}
				onBeforeToggle={onPopoverBeforeToggle}
				onToggle={onPopoverToggle}
				onKeyDown={onPopoverKeyDown}
				tabindex={-1}
			>
				{props.search && open() ? (
					<SearchField
						inputRef={(element) => {
							searchInput = element;
						}}
						value={searchValue()}
						onChange={setSearchValue}
						placeholder={props.search.placeholder}
						listboxId={listboxId}
						activeDescendant={activeDescendant()}
						testId={props.search.testId}
						class={clsx(
							props.search.inputClassName ?? "in-container",
							styles.searchInput,
						)}
					/>
				) : null}
				{/* labelled only while open so a closed select exposes exactly one
				element under its label (the trigger) to queries */}
				{/* biome-ignore lint/a11y/useAriaActivedescendantWithTabindex: tabindex is set, the rule reads only React's tabIndex */}
				<div
					ref={listbox}
					id={listboxId}
					class={styles.listBox}
					role="listbox"
					tabindex={-1}
					aria-labelledby={
						open()
							? (labelId() ?? props["aria-labelledby"] ?? hiddenAriaLabelId())
							: undefined
					}
					aria-activedescendant={activeDescendant()}
				>
					{renderedOptions()}
					{open() && visibleItemCount() === 0 ? (
						<div class={styles.noResults}>{t("common:noResults")}</div>
					) : null}
				</div>
			</div>
		</div>
	);
}

/** Renders the select's children, mapping `items` through them when they are a render function. */
function SelectChildren<T>(props: {
	items?: Iterable<T>;
	children: JSX.Element | ((item: T) => JSX.Element);
}) {
	const rendered = createMemo(() => props.children);
	const itemList = createMemo(() => [...(props.items ?? [])]);

	return (
		<>
			{(() => {
				const content = rendered();
				return typeof content === "function" ? (
					<For each={itemList()} keyed={itemKey}>
						{(item) => <>{(content as (item: T) => JSX.Element)(item())}</>}
					</For>
				) : (
					content
				);
			})()}
		</>
	);
}

/** Items are keyed by their `id` (or `key`) as callers map them to fresh objects on every render. */
function itemKey(item: unknown) {
	if (typeof item !== "object" || item === null) return item;
	const { id, key } = item as { id?: unknown; key?: unknown };
	return id ?? key ?? item;
}

function ariaInvalid(value: AriaInvalid | undefined) {
	return typeof value === "boolean" ? (value ? "true" : "false") : value;
}

function SearchField(props: {
	inputRef: (element: HTMLInputElement) => void;
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
	listboxId: string;
	activeDescendant?: string;
	testId?: string;
	class: string;
}) {
	let input: HTMLInputElement | undefined;

	return (
		<div
			class={styles.searchField}
			data-empty={props.value === "" ? "true" : undefined}
		>
			<Search aria-hidden="true" class={styles.icon} />
			<input
				type="search"
				ref={(element) => {
					input = element;
					props.inputRef(element);
				}}
				value={props.value}
				onInput={(event) => props.onChange(event.currentTarget.value)}
				placeholder={props.placeholder}
				autocomplete="off"
				role="combobox"
				aria-label="Search"
				aria-controls={props.listboxId}
				aria-expanded="true"
				aria-autocomplete="list"
				aria-activedescendant={props.activeDescendant}
				data-testid={props.testId}
				class={props.class}
			/>
			<button
				type="button"
				class={styles.searchClearButton}
				tabindex={-1}
				aria-label="Clear"
				onClick={() => {
					props.onChange("");
					input?.focus();
				}}
			>
				<X class={styles.icon} />
			</button>
		</div>
	);
}

function normalizeForSearch(value: string) {
	return value
		.normalize("NFD")
		.replace(/\p{Diacritic}/gu, "")
		.replace(/\p{Dash_Punctuation}/gu, " ")
		.toLowerCase();
}

function normalizeForSearchCached(value: string) {
	let normalized = normalizedTextCache.get(value);
	if (normalized === undefined) {
		normalized = normalizeForSearch(value);
		normalizedTextCache.set(value, normalized);
	}
	return normalized;
}

/** Case-, diacritic- and dash-insensitive (dash = space) "contains" matcher, the select's default search filter. */
export function searchContains(value: string, substring: string) {
	return normalizeForSearch(value).includes(normalizeForSearch(substring));
}

export interface SendouSelectItemProps {
	id: SelectKey;
	textValue?: string;
	isDisabled?: boolean;
	class?: string;
	"data-testid"?: string;
	"data-status"?: string;
	children: JSX.Element;
}

/** An option of `SendouSelect`; closed selects show only the selected option, open ones the search matches. */
export function SendouSelectItem(props: SendouSelectItemProps) {
	const select = useContext(SelectContext);
	const section = useContext(SelectSectionContext);

	// read only while searching, so the children are not created for hidden options
	let childrenText: string | undefined;
	const textValue = () => {
		if (props.textValue !== undefined) return props.textValue;
		if (childrenText === undefined) {
			const content = untrack(() => props.children);
			childrenText = typeof content === "string" ? content : "";
		}
		return childrenText;
	};
	const isDisabled = () =>
		!!props.isDisabled || !!select.disabledKeys()?.has(props.id);
	const visible = createMemo(() =>
		select.open()
			? select.matches(textValue())
			: select.selectedKey() === props.id,
	);

	const entry: ItemEntry = {
		id: () => props.id,
		textValue,
		disabled: isDisabled,
		visible,
		content: () => props.children,
	};
	onCleanup(select.registerItem(entry));
	if (section) onCleanup(section.add(entry));

	const isSelected = () => select.selectedKey() === props.id;
	const isFocused = () => select.focusedKey() === props.id;

	return (
		<Show when={visible()}>
			{/* biome-ignore lint/a11y/useFocusableInteractive: tabindex is set, the rule reads only React's tabIndex */}
			<div
				ref={(element) => select.elementEntries.set(element, entry)}
				id={select.optionIdFor(props.id)}
				role="option"
				tabindex={-1}
				aria-selected={isSelected() ? "true" : "false"}
				aria-disabled={isDisabled() ? "true" : undefined}
				data-disabled={isDisabled() ? "true" : undefined}
				data-testid={props["data-testid"]}
				data-status={props["data-status"]}
				// a string rebuilt in order, as `clsx` does: toggled classes would append in the order they changed
				class={[
					styles.item,
					"truncate",
					props.class,
					isFocused() ? styles.itemFocused : null,
					isSelected() ? styles.itemSelected : null,
				]
					.filter(Boolean)
					.join(" ")}
				onClick={() => {
					if (!isDisabled()) select.select(props.id);
				}}
				onPointerMove={() => {
					if (!isDisabled()) select.setFocusedKey(props.id);
				}}
			>
				{props.children}
			</div>
		</Show>
	);
}

interface SendouSelectItemSectionProps {
	heading: string;
	headingImg?: JSX.Element;
	children: JSX.Element;
	class?: string;
}

/** A group of `SendouSelectItem`s under a heading, hidden when none of them shows. */
export function SendouSelectItemSection(props: SendouSelectItemSectionProps) {
	const select = useContext(SelectContext);

	const members = new Set<ItemEntry>();
	const section = {
		add: (entry: ItemEntry) => {
			members.add(entry);
			return () => {
				members.delete(entry);
			};
		},
	};
	// created right away so the items have registered before the section decides whether to show
	const content = children(() => (
		<SelectSectionContext value={section}>
			{props.children}
		</SelectSectionContext>
	));
	const renderedContent = createMemo(() => content());

	const hasVisibleItems = () => {
		select.itemsVersion();
		for (const entry of members) {
			if (entry.visible()) return true;
		}
		return false;
	};

	return (
		<Show when={hasVisibleItems()}>
			{/* biome-ignore lint/a11y/useSemanticElements: a fieldset would carry form semantics this listbox section does not have */}
			<div role="group" aria-label={props.heading}>
				<div class={[props.class, styles.categoryHeading]}>
					{props.headingImg}
					{props.heading}
					<div class={styles.categoryDivider} />
				</div>
				{renderedContent()}
			</div>
		</Show>
	);
}
