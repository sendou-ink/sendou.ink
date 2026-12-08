// twin-of: ChipRadio.tsx@5e56cf80d8ca
import type { JSX } from "@solidjs/web";
import { merge } from "solid-js";
import styles from "./ChipRadio.module.css";

type AriaBoolean = boolean | "true" | "false";

interface SendouChipRadioGroupProps {
	"aria-label"?: string;
	"aria-labelledby"?: string;
	"aria-describedby"?: string;
	"aria-invalid"?: AriaBoolean | "grammar" | "spelling";
	"aria-errormessage"?: string;
	"aria-required"?: AriaBoolean;
	children: JSX.Element;
	orientation?: "horizontal" | "vertical";
	wrap?: boolean;
	class?: string;
}

interface SendouChipRadioProps {
	name: string;
	value: string;
	checked: boolean;
	onChange: (value: string) => void;
	/** Tooltip of the chip, for one showing only an icon. */
	title?: string;
	children: JSX.Element;
}

export function SendouChipRadioGroup(props: SendouChipRadioGroupProps) {
	const merged = merge(
		{ orientation: "horizontal" as const, wrap: false },
		props,
	);

	return (
		<div
			class={[styles.group, merged.class]}
			data-orientation={merged.orientation}
			data-wrap={String(merged.wrap)}
			role="radiogroup"
			aria-label={merged["aria-label"]}
			aria-labelledby={merged["aria-labelledby"]}
			aria-describedby={merged["aria-describedby"]}
			aria-invalid={ariaString(merged["aria-invalid"])}
			aria-errormessage={merged["aria-errormessage"]}
			aria-required={ariaString(merged["aria-required"])}
		>
			{merged.children}
		</div>
	);
}

export function SendouChipRadio(props: SendouChipRadioProps) {
	const id = () => `chip-radio-${props.name}-${props.value}`;

	return (
		<>
			<input
				type="radio"
				id={id()}
				name={props.name}
				value={props.value}
				checked={props.checked}
				onChange={() => props.onChange(props.value)}
				class={styles.radio}
			/>
			<label for={id()} class={styles.label} title={props.title}>
				{props.children}
			</label>
		</>
	);
}

function ariaString<T extends string>(value: boolean | T | undefined) {
	return typeof value === "boolean"
		? (String(value) as "true" | "false")
		: value;
}
