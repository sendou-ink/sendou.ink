import { createSignal, Show } from "solid-js";
import { SendouDialog } from "~/components/elements/Dialog";
import { ImagePlus } from "~/components/icons/lucide";
import type { CustomFieldRenderProps } from "~/form";
import { FormField } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { addPostImages } from "../api/helpdesk-mutations";
import { addPostImagesSchema } from "../helpdesk-schemas";
import styles from "./HelpdeskAddPostImages.module.css";
import { HelpdeskImagesFormField } from "./HelpdeskImagesFormField";

/** A tile next to a post's images that opens a dialog for its requester to add more of them, at most `maxCount`. */
export function HelpdeskAddPostImages(props: {
	postId: number;
	maxCount: number;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const [isOpen, setIsOpen] = createSignal(false);

	return (
		<>
			<button
				type="button"
				class={styles.tile}
				onClick={() => setIsOpen(true)}
				data-testid="helpdesk-add-images-button"
			>
				<ImagePlus size={20} aria-hidden="true" />
				{t("helpdesk:post.addImages")}
			</button>
			<Show when={isOpen()}>
				<SendouDialog
					heading={t("helpdesk:post.addImages.heading")}
					onClose={() => setIsOpen(false)}
				>
					<SendouForm
						schema={addPostImagesSchema}
						mutation={addPostImages}
						defaultValues={{ postId: props.postId }}
						submitButtonText={t("helpdesk:post.addImages")}
						submitButtonTestId="helpdesk-add-images-submit"
						hideSubmitButtonWhen={(values) => !values.images?.length}
						onSuccess={() => setIsOpen(false)}
						fullWidth
					>
						<FormField name="images">
							{(fieldProps: CustomFieldRenderProps) => (
								<HelpdeskImagesFormField
									{...(fieldProps as CustomFieldRenderProps<string[]>)}
									maxCount={props.maxCount}
								/>
							)}
						</FormField>
					</SendouForm>
				</SendouDialog>
			</Show>
		</>
	);
}
