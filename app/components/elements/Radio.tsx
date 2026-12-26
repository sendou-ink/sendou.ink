import type { JSX } from "@solidjs/web";
import {
	createContext,
	createSignal,
	createUniqueId,
	useContext,
} from "solid-js";
import {
	initialCheckedAttribute,
	restoreCheckedRadios,
} from "~/components/elements/initial-checked-attribute";
import styles from "./Radio.module.css";

interface RadioGroupContextValue {
	name: string;
	value: string | null;
	isDisabled?: boolean;
	onChange: (value: string) => void;
}

const RadioGroupContext = createContext<RadioGroupContextValue>();

export function SendouRadioGroup(props: {
	value: string | null;
	onChange: (value: string) => void;
	isDisabled?: boolean;
	class?: string;
	"aria-label"?: string;
	onMouseDown?: (event: MouseEvent) => void;
	children: JSX.Element;
}) {
	const name = createUniqueId();
	const group: RadioGroupContextValue = {
		name,
		get value() {
			return props.value;
		},
		get isDisabled() {
			return props.isDisabled;
		},
		onChange: (value) => props.onChange(value),
	};

	return (
		<div
			role="radiogroup"
			aria-label={props["aria-label"]}
			class={props.class}
			onMouseDown={(event) => props.onMouseDown?.(event)}
		>
			<RadioGroupContext value={group}>{props.children}</RadioGroupContext>
		</div>
	);
}

/** Passed to a render function child; its fields are getters, read them where they are used. */
interface SendouRadioRenderProps {
	isSelected: boolean;
	isFocusVisible: boolean;
	isHovered: boolean;
}

export function SendouRadio(props: {
	value: string;
	class?: string;
	"aria-label"?: string;
	"data-testid"?: string;
	onClick?: () => void;
	children:
		| JSX.Element
		| ((renderProps: SendouRadioRenderProps) => JSX.Element);
}) {
	const group = useContext(RadioGroupContext);

	const [isFocusVisible, setFocusVisible] = createSignal(false);
	const [isHovered, setHovered] = createSignal(false);

	const isSelected = () => group.value === props.value;
	const renderProps: SendouRadioRenderProps = {
		get isSelected() {
			return isSelected();
		},
		get isFocusVisible() {
			return isFocusVisible();
		},
		get isHovered() {
			return isHovered();
		},
	};

	return (
		<label
			class={props.class}
			data-testid={props["data-testid"]}
			data-selected={isSelected() ? "true" : undefined}
			onPointerEnter={() => setHovered(true)}
			onPointerLeave={() => setHovered(false)}
		>
			<input
				type="radio"
				class={styles.input}
				name={group.name}
				value={props.value}
				checked={isSelected()}
				ref={initialCheckedAttribute(isSelected)}
				disabled={group.isDisabled}
				aria-label={props["aria-label"]}
				onChange={(event) => {
					restoreCheckedRadios(event.currentTarget);
					group.onChange(props.value);
				}}
				onClick={() => props.onClick?.()}
				onFocus={(event) =>
					setFocusVisible(event.currentTarget.matches(":focus-visible"))
				}
				onBlur={() => setFocusVisible(false)}
			/>
			{(() => {
				const content = props.children;
				return typeof content === "function" ? content(renderProps) : content;
			})()}
		</label>
	);
}
