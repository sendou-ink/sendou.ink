import { SendouButton } from "~/components/elements/Button";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/q-mutations";
import { updateGroupNoteSchema } from "../q-schemas";

/** Edits the viewer's own note shown in their group's card. */
export function GroupNoteForm(props: {
	note?: string | null;
	stopEditing: () => void;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouForm
			schema={updateGroupNoteSchema}
			mutation={mutations.updateNote}
			defaultValues={{ value: props.note ?? "" }}
			class="stack sm mt-1"
			submitButtonText={t("common:actions.save")}
			submitButtonVariant="minimal"
			submitButtonSize="miniscule"
			secondarySubmit={
				<SendouButton
					variant="minimal-destructive"
					size="miniscule"
					onClick={props.stopEditing}
				>
					{t("common:actions.cancel")}
				</SendouButton>
			}
			onSuccess={props.stopEditing}
		>
			{({ FormField }) => <FormField name="value" autoFocus />}
		</SendouForm>
	);
}
