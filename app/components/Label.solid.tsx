// twin-of: Label.tsx@6b094df3bd1a
import type { JSX } from "@solidjs/web";
import styles from "./Label.module.css";

type LabelProps = {
	children?: JSX.Element;
	for?: string;
	id?: string;
	valueLimits?: {
		current: number;
		max: number;
	};
	required?: boolean;
	class?: string;
	spaced?: boolean;
};

export function Label(props: LabelProps) {
	const state = () =>
		props.valueLimits ? lengthState(props.valueLimits) : undefined;

	return (
		<div
			class={[
				styles.container,
				props.class,
				{ "mb-0": props.spaced === false },
			]}
		>
			<label for={props.for} id={props.id}>
				{props.children}{" "}
				{props.required ? <span class="text-error">*</span> : null}
			</label>
			{props.valueLimits ? (
				<div
					class={{
						[styles.value]: true,
						[styles.valueError]: state() === "error",
						[styles.valueWarning]: state() === "warning",
					}}
					data-testid="label-value-counter"
					data-length-state={state()}
				>
					{props.valueLimits.current}/{props.valueLimits.max}
				</div>
			) : null}
		</div>
	);
}

function lengthState(valueLimits: NonNullable<LabelProps["valueLimits"]>) {
	if (valueLimits.current > valueLimits.max) return "error";
	if (valueLimits.current / valueLimits.max >= 0.9) return "warning";

	return undefined;
}
