import { type JSX, Portal } from "@solidjs/web";
import {
	children,
	createEffect,
	createSignal,
	createUniqueId,
	For,
	onFlush,
	Show,
} from "solid-js";
import {
	SendouButton,
	type SendouButtonProps,
} from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { type Fetcher, useFetcher } from "~/glue/fetcher";
import { useFormAction } from "~/glue/form-action";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { FormMessage } from "./FormMessage";
import { SubmitButton } from "./SubmitButton";

/**
 * Opens a confirm dialog when its child (the trigger, e.g. a `<SendouButton>`) is clicked and submits
 * the fields when confirmed. The trigger is wired up after hydration: it gets `type="button"` and a
 * click listener opening the dialog.
 */
export function FormWithConfirm(props: {
	fields?: (
		| [name: string, value: string | number]
		| readonly [name: string, value: string | number]
	)[];
	children?: JSX.Element;
	dialogHeading: string;
	/** shown below the heading in the confirm dialog */
	description?: JSX.Element;
	submitButtonText?: string;
	action?: string;
	submitButtonTestId?: string;
	submitButtonVariant?: SendouButtonProps["variant"];
	/** the dialog opens but can't be confirmed, `description` telling why */
	isSubmitDisabled?: boolean;
	fetcher?: Fetcher<any>;
	/** controlled open state, no child trigger needed */
	isOpen?: boolean;
	onOpenChange?: (isOpen: boolean) => void;
	/** runs instead of submitting a form (a mutation call or a client only action) */
	onConfirm?: () => void;
}) {
	const componentsFetcher = useFetcher();
	const fetcher = () => props.fetcher ?? componentsFetcher;

	const isHydrated = useHydrated();
	const { t } = useTranslation(["common"]);
	const [internalOpen, setInternalOpen] = createSignal(false);
	const id = createUniqueId();
	const formAction = useFormAction(() => props.action);
	const trigger = children(() => props.children);
	const description = children(() => props.description);

	const dialogOpen = () =>
		props.isOpen !== undefined ? props.isOpen : internalOpen();
	const submitButtonTestId = () => props.submitButtonTestId ?? "submit-button";
	const submitButtonVariant = () => props.submitButtonVariant ?? "destructive";

	const openDialog = () => {
		props.onOpenChange?.(true);
		setInternalOpen(true);
	};
	const closeDialog = () => {
		props.onOpenChange?.(false);
		setInternalOpen(false);
	};

	createEffect(
		() => trigger.toArray(),
		(elements) => {
			const cleanups: Array<() => void> = [];
			for (const element of elements) {
				if (!(element instanceof HTMLElement)) continue;

				element.setAttribute("type", "button");
				const onClick = () => openDialog();
				element.addEventListener("click", onClick);
				cleanups.push(() => element.removeEventListener("click", onClick));
			}

			return () => {
				for (const cleanup of cleanups) cleanup();
			};
		},
	);

	const onSubmit = (
		event: SubmitEvent & { currentTarget: HTMLFormElement },
	) => {
		event.preventDefault();
		closeDialog();
		void fetcher().submit(new FormData(event.currentTarget, event.submitter), {
			method: "post",
			action: props.action,
		});
	};

	return (
		<>
			{/* using portal here makes nesting this component in another form work */}
			<Show when={isHydrated() && !props.onConfirm}>
				<Portal mount={document.body}>
					<form
						id={id}
						class="hidden"
						method="post"
						action={formAction()}
						onSubmit={onSubmit}
					>
						<For each={props.fields ?? []} keyed={false}>
							{(field) => (
								<input type="hidden" name={field()[0]} value={field()[1]} />
							)}
						</For>
					</form>
				</Portal>
			</Show>
			<SendouDialog
				heading={props.dialogHeading}
				isOpen={dialogOpen()}
				onClose={closeDialog}
				onOpenChange={closeDialog}
				isDismissable
			>
				<div class="stack md">
					{description() ? (
						<FormMessage type="info">{description()}</FormMessage>
					) : null}
					<div class="stack horizontal md justify-center mt-2">
						{props.onConfirm ? (
							<SendouButton
								variant={submitButtonVariant()}
								isDisabled={props.isSubmitDisabled}
								testId={dialogOpen() ? "confirm-button" : submitButtonTestId()}
								onClick={() => {
									// closes now, not once a mutation `onConfirm` calls has landed
									onFlush(() => closeDialog());
									props.onConfirm?.();
								}}
							>
								{props.submitButtonText ?? t("common:actions.delete")}
							</SendouButton>
						) : (
							<SubmitButton
								form={id}
								variant={submitButtonVariant()}
								isDisabled={props.isSubmitDisabled}
								testId={dialogOpen() ? "confirm-button" : submitButtonTestId()}
							>
								{props.submitButtonText ?? t("common:actions.delete")}
							</SubmitButton>
						)}
					</div>
				</div>
			</SendouDialog>
			{trigger()}
		</>
	);
}
