// twin-of: Switch.tsx@06954cf20210
import type { JSX } from "@solidjs/web";
import { initialCheckedAttribute } from "~/glue/form-controls";
import { createSeededSignal } from "~/hooks/seeded-signal";
import styles from "./Switch.module.css";

interface SendouSwitchProps {
	id?: string;
	isSelected?: boolean;
	defaultSelected?: boolean;
	onChange?: (isSelected: boolean) => void;
	isDisabled?: boolean;
	size?: "small" | "large";
	"aria-label"?: string;
	"aria-describedby"?: string;
	"aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
	"aria-errormessage"?: string;
	"data-testid"?: string;
	children?: JSX.Element;
}

export function SendouSwitch(props: SendouSwitchProps) {
	const [uncontrolledSelected, setUncontrolledSelected] = createSeededSignal(
		() => props.defaultSelected ?? false,
	);

	return (
		<label
			class={[
				styles.root,
				{
					[styles.small]: props.size === "small",
					[styles.large]: props.size === "large",
				},
			]}
			data-testid={props["data-testid"]}
		>
			<input
				id={props.id}
				type="checkbox"
				// biome-ignore lint/a11y/useAriaPropsForRole: the native checked attribute supplies the switch state
				role="switch"
				class={styles.input}
				checked={props.isSelected ?? uncontrolledSelected()}
				ref={initialCheckedAttribute(
					() => props.isSelected ?? uncontrolledSelected(),
				)}
				disabled={props.isDisabled}
				aria-label={props["aria-label"]}
				aria-describedby={props["aria-describedby"]}
				aria-invalid={
					typeof props["aria-invalid"] === "boolean"
						? props["aria-invalid"]
							? "true"
							: "false"
						: props["aria-invalid"]
				}
				aria-errormessage={props["aria-errormessage"]}
				onChange={(event) => {
					const checked = event.currentTarget.checked;
					setUncontrolledSelected(checked);
					// a controlled switch shows `isSelected` until the parent changes it, as React does
					if (props.isSelected !== undefined) {
						event.currentTarget.checked = props.isSelected;
					}
					props.onChange?.(checked);
				}}
			/>
			<div class={styles.indicator} />
			{props.children}
		</label>
	);
}
