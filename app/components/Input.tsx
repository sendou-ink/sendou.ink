import type { JSX } from "@solidjs/web";
import { onSettled } from "solid-js";
import { whenAttached } from "~/utils/when-attached";
import styles from "./Input.module.css";

export function Input(props: {
	name?: string;
	id?: string;
	class?: string;
	minLength?: number;
	maxLength?: number;
	required?: boolean;
	defaultValue?: string;
	leftAddon?: string;
	icon?: JSX.Element;
	type?: "number" | "date" | "search";
	min?: number;
	max?: number | string;
	pattern?: string;
	list?: string;
	testId?: string;
	"aria-label"?: string;
	value?: string;
	placeholder?: string;
	/** Fires on every keystroke like React's `onChange` (bound to the native `input` event). */
	onChange?: JSX.EventHandler<HTMLInputElement, Event>;
	onKeyDown?: JSX.EventHandler<HTMLInputElement, KeyboardEvent>;
	onBlur?: JSX.EventHandler<HTMLInputElement, FocusEvent>;
	disableAutoComplete?: boolean;
	readOnly?: boolean;
	autoFocus?: boolean;
	ref?: (el: HTMLInputElement) => void;
}) {
	let input!: HTMLInputElement;

	// React focuses an autoFocus input it mounts on the client, the attribute only covers the server render
	onSettled(() => {
		if (!props.autoFocus) return;

		return whenAttached(
			() => input,
			() => {
				if (document.activeElement !== input) input.focus();
			},
		);
	});

	return (
		<div
			class={[
				styles.container,
				props.class,
				{ [styles.readOnly]: props.readOnly },
			]}
		>
			{props.leftAddon ? (
				<div class={styles.addon}>{props.leftAddon}</div>
			) : null}
			<input
				ref={(el) => {
					input = el;
					props.ref?.(el);
				}}
				class="in-container"
				name={props.name}
				id={props.id}
				minlength={props.minLength}
				maxlength={props.maxLength}
				min={props.min}
				max={props.max}
				pattern={props.pattern}
				list={props.list}
				data-testid={props.testId}
				// one `value` binding: with `defaultValue` next to it the server render drops the attribute
				value={props.value ?? props.defaultValue}
				onInput={(event) => props.onChange?.(event)}
				onKeyDown={(event) => props.onKeyDown?.(event)}
				onBlur={(event) => props.onBlur?.(event)}
				aria-label={props["aria-label"]}
				required={props.required}
				placeholder={props.placeholder}
				type={props.type}
				enterkeyhint={props.type === "search" ? "search" : undefined}
				autocomplete={props.disableAutoComplete ? "one-time-code" : undefined}
				readonly={props.readOnly}
				autofocus={props.autoFocus}
			/>
			{props.icon}
		</div>
	);
}
