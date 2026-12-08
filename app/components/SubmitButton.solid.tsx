// twin-of: SubmitButton.tsx@0f9fb73de463
import { omit } from "solid-js";
import type { FetcherState } from "~/glue/fetcher";
import type { ActionsOf } from "~/utils/action-schemas";
import type { AnySchema } from "~/utils/schema";
import { SendouButton, type SendouButtonProps } from "./elements/Button";

type SubmitButtonProps<TSchema extends AnySchema> = SendouButtonProps & {
	/** fetcher.state(), to tell apart submitting state between multiple forms */
	state?: FetcherState;
	testId?: string;
} & (
		| {
				/** Route's action schema, only used for typing `_action`. */
				schema: TSchema;
				_action: ActionsOf<TSchema>;
		  }
		| { schema?: never; _action?: never }
	);

export function SubmitButton<TSchema extends AnySchema>(
	props: SubmitButtonProps<TSchema>,
) {
	const rest = omit(
		props as SendouButtonProps & {
			state?: FetcherState;
			testId?: string;
			schema?: TSchema;
			_action?: ActionsOf<TSchema>;
		},
		"children",
		"state",
		"schema",
		"_action",
		"testId",
	);

	const isSubmitting = () => (props.state ? props.state !== "idle" : false);

	const name = () => {
		if (props.name) return props.name;
		if (props._action) return "_action";

		return undefined;
	};

	const value = () => {
		if (props.value) return props.value;
		if (props._action) return props._action;

		return undefined;
	};

	return (
		<SendouButton
			{...rest}
			isPending={props.isPending || isSubmitting()}
			type="submit"
			name={name()}
			value={value()}
			data-testid={props.testId ?? "submit-button"}
		>
			{props.children}
		</SendouButton>
	);
}
