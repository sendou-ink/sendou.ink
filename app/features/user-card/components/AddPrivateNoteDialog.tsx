import { SendouDialog } from "~/components/elements/Dialog";
import type { Tables } from "~/db/tables";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/user-card-mutations";
import { userCardNoteSaveSchema } from "../user-card-schemas";

type PrivateNote = Pick<Tables["PrivateUserNote"], "text" | "sentiment">;

/** Saves the viewer's private note on the user and closes on success. Saving empty text with a neutral sentiment deletes the note. */
export function AddPrivateNoteDialog(props: {
	userId: number;
	username: string;
	note: PrivateNote | null;
	onClose: () => void;
	onSaved: () => void;
}) {
	const { t } = useTranslation(["q", "common"]);

	return (
		<SendouDialog
			heading={t("q:privateNote.header", { name: props.username })}
			onClose={props.onClose}
		>
			<SendouForm
				schema={userCardNoteSaveSchema}
				mutation={mutations.saveUserCardNote}
				defaultValues={{
					targetUserId: props.userId,
					comment: props.note?.text ?? "",
					sentiment: props.note?.sentiment ?? "NEUTRAL",
				}}
				submitButtonText={t("common:actions.save")}
				onSuccess={() => {
					props.onSaved();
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
