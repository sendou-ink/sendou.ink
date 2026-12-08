// twin-of: Label.tsx@f7d3a3026c48
import type { JSX } from "@solidjs/web";
import styles from "./Label.module.css";

export function SendouLabel(props: {
	children: JSX.Element;
	required?: boolean;
	for?: string;
}) {
	return (
		<label class={styles.label} for={props.for}>
			{props.children}{" "}
			{props.required ? <span class="text-error">*</span> : null}
		</label>
	);
}
