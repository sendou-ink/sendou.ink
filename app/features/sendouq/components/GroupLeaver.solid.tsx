// twin-of: GroupLeaver.tsx@b9b4737c372e
import { ActionButton } from "~/components/ActionButton";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { SENDOUQ_LOOKING_PAGE } from "~/utils/urls";
import { lookingSchema } from "../q-action-schemas";

export function GroupLeaver(props: {
	type: "LEAVE_GROUP" | "LEAVE_Q" | "GO_BACK";
}) {
	const { t } = useTranslation(["q", "common"]);

	return (
		<ActionButton
			schema={lookingSchema}
			action="LEAVE_GROUP"
			formAction={SENDOUQ_LOOKING_PAGE}
			variant="minimal-destructive"
			size="small"
			confirm={
				// leave without confirm if alone
				props.type === "LEAVE_GROUP"
					? {
							dialogHeading: t("q:looking.groups.actions.leaveGroup.confirm"),
							submitButtonText: t("common:actions.leave"),
						}
					: undefined
			}
		>
			{props.type === "LEAVE_GROUP"
				? t("q:looking.groups.actions.leaveGroup")
				: props.type === "LEAVE_Q"
					? t("q:looking.groups.actions.leaveQ")
					: t("q:looking.groups.actions.goBack")}
		</ActionButton>
	);
}
