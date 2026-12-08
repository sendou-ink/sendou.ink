// twin-of: ComposerSuggestions.tsx@85be8e3b04f4
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, For } from "solid-js";
import { useFloatingLayer } from "~/components/elements/useFloatingLayer";
import styles from "./ComposerSuggestions.module.css";

export interface ComposerSuggestion {
	key: string;
	label: string;
	image: JSX.Element;
}

export function ComposerSuggestions<T extends ComposerSuggestion>(props: {
	id: string;
	anchorRef: () => HTMLElement | undefined;
	suggestions: T[];
	activeKey: string | null;
	onSelect: (suggestion: T) => void;
	"aria-label": string;
}) {
	let popover: HTMLDivElement | undefined;
	const isOpen = createMemo(() => props.suggestions.length > 0);

	createEffect(isOpen, (open) => {
		if (!popover) return;

		if (open && !popover.matches(":popover-open")) {
			popover.showPopover();
		} else if (!open && popover.matches(":popover-open")) {
			popover.hidePopover();
		}
	});

	useFloatingLayer({
		isOpen,
		floating: () => popover,
		getAnchor: () => props.anchorRef() ?? null,
		placement: () => "top",
	});

	return (
		<div ref={popover} popover="manual" class={styles.popover}>
			<div id={props.id} role="listbox" aria-label={props["aria-label"]}>
				<For each={props.suggestions} keyed={(suggestion) => suggestion.key}>
					{(suggestion) => (
						// biome-ignore lint/a11y/useFocusableInteractive: tabindex is set, the rule reads only React's tabIndex
						<div
							id={composerSuggestionId(props.id, suggestion().key)}
							role="option"
							tabindex={-1}
							aria-selected={
								suggestion().key === props.activeKey ? "true" : "false"
							}
							class={[
								styles.option,
								{ [styles.optionActive]: suggestion().key === props.activeKey },
							]}
							onPointerDown={(event) => event.preventDefault()}
							onClick={() => props.onSelect(suggestion())}
						>
							{suggestion().image}
							<span class="truncate">{suggestion().label}</span>
						</div>
					)}
				</For>
			</div>
		</div>
	);
}

export function composerSuggestionId(listboxId: string, key: string) {
	return `${listboxId}-${key}`;
}
