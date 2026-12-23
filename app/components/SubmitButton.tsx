import { omit } from "solid-js";
import { SendouButton, type SendouButtonProps } from "./elements/Button";

export function SubmitButton(props: SendouButtonProps) {
	const rest = omit(props, "children", "testId");

	return (
		<SendouButton
			{...rest}
			type="submit"
			data-testid={props.testId ?? "submit-button"}
		>
			{props.children}
		</SendouButton>
	);
}
