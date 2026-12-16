import { ImagePlus } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { SendouDialog } from "~/components/elements/Dialog";
import type { CustomFieldRenderProps } from "~/form";
import { SendouForm } from "~/form/SendouForm";
import { addPostImagesSchema } from "../helpdesk-schemas";
import { helpdeskPostPage } from "../helpdesk-urls";
import styles from "./HelpdeskAddPostImages.module.css";
import { HelpdeskImagesFormField } from "./HelpdeskImagesFormField";

/** A tile next to a post's images that opens a dialog for its requester to add more of them, at most `maxCount`. */
export function HelpdeskAddPostImages({
	postId,
	maxCount,
}: {
	postId: number;
	maxCount: number;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const [isOpen, setIsOpen] = React.useState(false);

	return (
		<>
			<button
				type="button"
				className={styles.tile}
				onClick={() => setIsOpen(true)}
				data-testid="helpdesk-add-images-button"
			>
				<ImagePlus size={20} aria-hidden />
				{t("helpdesk:post.addImages")}
			</button>
			{isOpen ? (
				<SendouDialog
					heading={t("helpdesk:post.addImages.heading")}
					onClose={() => setIsOpen(false)}
				>
					<SendouForm
						schema={addPostImagesSchema}
						action={helpdeskPostPage(postId)}
						submitButtonText={t("helpdesk:post.addImages")}
						submitButtonTestId="helpdesk-add-images-submit"
						hideSubmitButtonWhen={(values) => !values.images?.length}
						onSuccess={() => setIsOpen(false)}
						fullWidth
					>
						{({ FormField }) => (
							<FormField name="images">
								{(props: CustomFieldRenderProps) => (
									<HelpdeskImagesFormField
										{...(props as CustomFieldRenderProps<string[]>)}
										maxCount={maxCount}
									/>
								)}
							</FormField>
						)}
					</SendouForm>
				</SendouDialog>
			) : null}
		</>
	);
}
