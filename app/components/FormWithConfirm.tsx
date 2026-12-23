import type { JSX } from "@solidjs/web";
import { children, createEffect, createSignal, onFlush } from "solid-js";
import {
	SendouButton,
	type SendouButtonProps,
} from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { FormMessage } from "./FormMessage";

/**
 * Opens a confirm dialog when its child (the trigger, e.g. a `<SendouButton>`) is clicked and calls
 * `onConfirm` when confirmed. The trigger is wired up after hydration: it gets `type="button"` and a
 * click listener opening the dialog.
 */
export function FormWithConfirm(props: {
	children?: JSX.Element;
	dialogHeading: string;
	/** shown below the heading in the confirm dialog */
	description?: JSX.Element;
	submitButtonText?: string;
	submitButtonTestId?: string;
	submitButtonVariant?: SendouButtonProps["variant"];
	/** the dialog opens but can't be confirmed, `description` telling why */
	isSubmitDisabled?: boolean;
	/** controlled open state, no child trigger needed */
	isOpen?: boolean;
	onOpenChange?: (isOpen: boolean) => void;
	onConfirm: () => void;
}) {
	const { t } = useTranslation(["common"]);
	const [internalOpen, setInternalOpen] = createSignal(false);
	const trigger = children(() => props.children);
	const description = children(() => props.description);

	const dialogOpen = () =>
		props.isOpen !== undefined ? props.isOpen : internalOpen();
	const submitButtonTestId = () => props.submitButtonTestId ?? "submit-button";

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

	return (
		<>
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
						<SendouButton
							variant={props.submitButtonVariant ?? "destructive"}
							isDisabled={props.isSubmitDisabled}
							testId={dialogOpen() ? "confirm-button" : submitButtonTestId()}
							onClick={() => {
								// closes now, not once a mutation `onConfirm` calls has landed
								onFlush(() => closeDialog());
								props.onConfirm();
							}}
						>
							{props.submitButtonText ?? t("common:actions.delete")}
						</SendouButton>
					</div>
				</div>
			</SendouDialog>
			{trigger()}
		</>
	);
}
