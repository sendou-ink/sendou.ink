// twin-of: AddPrivateNoteDialog.tsx@9043ca32171c
import { revalidate } from "@solidjs/router";
import { SendouDialog } from "~/components/elements/Dialog";
import type { Tables } from "~/db/tables";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { userCardNotePage } from "~/utils/urls";
import { userCardNoteSaveSchema } from "../user-card-schemas";

type PrivateNote = Pick<Tables["PrivateUserNote"], "text" | "sentiment">;

/**
 * Posts to the `/user-card/:id/note` resource route and closes on success. Saving empty text with
 * a neutral sentiment deletes the note (handled by the route).
 */
export function AddPrivateNoteDialog(props: {
	userId: number;
	username: string;
	note: PrivateNote | null;
	onClose: () => void;
}) {
	const { t } = useTranslation(["q", "common"]);

	return (
		<SendouDialog
			heading={t("q:privateNote.header", { name: props.username })}
			onClose={props.onClose}
		>
			<SendouForm
				schema={userCardNoteSaveSchema}
				action={userCardNotePage(props.userId)}
				defaultValues={{
					comment: props.note?.text ?? "",
					sentiment: props.note?.sentiment ?? "NEUTRAL",
				}}
				submitButtonText={t("common:actions.save")}
				onSuccess={() => {
					// the loaders showing the note, as React Router revalidates them after an action
					revalidate();
					props.onClose();
				}}
			>
				{({ FormField }) => (
					<>
						<FormField name="comment" />
						<FormField name="sentiment" />
					</>
				)}
			</SendouForm>
		</SendouDialog>
	);
}
