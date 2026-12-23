import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/q-mutations";

export function GroupLeaver(props: {
	type: "LEAVE_GROUP" | "LEAVE_Q" | "GO_BACK";
}) {
	const { t } = useTranslation(["q", "common"]);
	const leaveGroup = useMutation(mutations.leaveGroup);

	const text = () =>
		props.type === "LEAVE_GROUP"
			? t("q:looking.groups.actions.leaveGroup")
			: props.type === "LEAVE_Q"
				? t("q:looking.groups.actions.leaveQ")
				: t("q:looking.groups.actions.goBack");

	// leave without confirm if alone
	return (
		<>
			{props.type === "LEAVE_GROUP" ? (
				<FormWithConfirm
					dialogHeading={t("q:looking.groups.actions.leaveGroup.confirm")}
					submitButtonText={t("common:actions.leave")}
					onConfirm={() => void leaveGroup()}
				>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						isPending={leaveGroup.pending()}
					>
						{text()}
					</SendouButton>
				</FormWithConfirm>
			) : (
				<SendouButton
					variant="minimal-destructive"
					size="small"
					isPending={leaveGroup.pending()}
					onClick={() => void leaveGroup()}
				>
					{text()}
				</SendouButton>
			)}
		</>
	);
}
