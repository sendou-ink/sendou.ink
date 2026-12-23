import type { JSX } from "@solidjs/web";
import { For, omit, Show } from "solid-js";
import { useFetcher } from "~/glue/fetcher";
import { useFormAction } from "~/glue/form-action";
import {
	type ActionsOf,
	type FieldsOf,
	serializeFieldValue,
} from "~/utils/action-schemas";
import type { AnySchema } from "~/utils/schema";
import { SendouButton, type SendouButtonProps } from "./elements/Button";
import { FormWithConfirm } from "./FormWithConfirm";
import { SubmitButton } from "./SubmitButton";

// XXX: goes with the helpdesk pages, the last ones submitting to a route action
interface ActionButtonBaseProps<
	TSchema extends AnySchema,
	TAction extends ActionsOf<TSchema>,
> extends Omit<SendouButtonProps, "type" | "name" | "value" | "form"> {
	/** Route's action schema, only used for typing `action` and `fields`. */
	schema: TSchema;
	action: TAction;
	/** Defaults to the current route. */
	formAction?: string;
	formClassName?: string;
	/** submits only after the user confirms via a dialog */
	confirm?: {
		dialogHeading: string;
		description?: JSX.Element;
		submitButtonText?: string;
		submitButtonVariant?: SendouButtonProps["variant"];
	};
}

type ActionButtonProps<
	TSchema extends AnySchema,
	TAction extends ActionsOf<TSchema>,
> = ActionButtonBaseProps<TSchema, TAction> &
	// biome-ignore lint/complexity/noBannedTypes: {} models "branch with no extra fields"
	({} extends FieldsOf<TSchema, TAction>
		? { fields?: FieldsOf<TSchema, TAction> }
		: { fields: FieldsOf<TSchema, TAction> });

/**
 * Button that submits a mutation to a route action as `_action` + hidden fields,
 * type checked against the route's action schema.
 *
 * @example
 * <ActionButton
 *   schema={lookingSchema}
 *   action="LIKE"
 *   fields={{ targetGroupId: group.id }}
 * >
 *   {t("q:looking.groups.actions.invite")}
 * </ActionButton>
 */
export function ActionButton<
	TSchema extends AnySchema,
	const TAction extends ActionsOf<TSchema>,
>(props: ActionButtonProps<TSchema, TAction>) {
	const buttonProps = omit(
		props as ActionButtonBaseProps<TSchema, TAction> & { fields?: unknown },
		"schema",
		"action",
		"fields",
		"formAction",
		"formClassName",
		"confirm",
		"children",
	);
	const fetcher = useFetcher();
	const formAction = useFormAction(() => props.formAction);

	const fieldEntries = () =>
		Object.entries((props.fields ?? {}) as Record<string, unknown>).flatMap(
			([name, value]) =>
				value === undefined || value === null
					? []
					: ([[name, serializeFieldValue(value)]] as const),
		);

	const onSubmit = (
		event: SubmitEvent & { currentTarget: HTMLFormElement },
	) => {
		event.preventDefault();
		void fetcher.submit(new FormData(event.currentTarget, event.submitter), {
			method: "post",
			action: props.formAction,
		});
	};

	const submitConfirmed = () => {
		// biome-ignore lint/plugin: the props are type checked against the schema
		void fetcher.submit(
			{ _action: props.action, ...Object.fromEntries(fieldEntries()) },
			{ method: "post", action: props.formAction },
		);
	};

	return (
		<Show
			when={props.confirm}
			fallback={
				<form
					method="post"
					action={formAction()}
					class={props.formClassName}
					onSubmit={onSubmit}
				>
					<For each={fieldEntries()} keyed={false}>
						{(field) => (
							<input type="hidden" name={field()[0]} value={field()[1]} />
						)}
					</For>
					<SubmitButton
						schema={props.schema}
						_action={props.action}
						state={fetcher.state()}
						{...buttonProps}
					>
						{props.children}
					</SubmitButton>
				</form>
			}
		>
			{(confirm) => (
				<FormWithConfirm
					dialogHeading={confirm().dialogHeading}
					description={confirm().description}
					submitButtonText={confirm().submitButtonText}
					submitButtonVariant={confirm().submitButtonVariant}
					onConfirm={submitConfirmed}
				>
					<SendouButton {...buttonProps}>{props.children}</SendouButton>
				</FormWithConfirm>
			)}
		</Show>
	);
}
