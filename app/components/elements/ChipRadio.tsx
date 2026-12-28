import type { JSX } from "@solidjs/web";
import {
	initialCheckedAttribute,
	restoreCheckedRadios,
} from "~/components/elements/initial-checked-attribute";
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
	return (
		<div
			class={[styles.group, props.class]}
			data-orientation={props.orientation ?? "horizontal"}
			data-wrap={String(props.wrap ?? false)}
			role="radiogroup"
			aria-label={props["aria-label"]}
			aria-labelledby={props["aria-labelledby"]}
			aria-describedby={props["aria-describedby"]}
			aria-invalid={ariaString(props["aria-invalid"])}
			aria-errormessage={props["aria-errormessage"]}
			aria-required={ariaString(props["aria-required"])}
		>
			{props.children}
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
				ref={initialCheckedAttribute(() => props.checked)}
				onChange={(event) => {
					restoreCheckedRadios(event.currentTarget);
					props.onChange(props.value);
				}}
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
