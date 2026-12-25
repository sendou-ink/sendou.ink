import { SendouDialog } from "~/components/elements/Dialog";
import { toastQueue } from "~/components/elements/Toast";
import { FormMessage } from "~/components/FormMessage";
import { SendouForm } from "~/form";
import type { FormRenderProps } from "~/form/SendouForm";
import { useFormValue } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useMatches } from "~/modules/page-routes/matches";
import * as mutations from "../api/user-report-mutations";
import { INAPPROPRIATE_NICKNAME_CATEGORY } from "../user-report-constants";
import { reportUserSchema } from "../user-report-schemas";
import styles from "./ReportUserDialog.module.css";

const SENDOUQ_MATCH_ROUTE_ID = "features/sendouq-match/routes/q_.match.$id";

type ReportFormFieldComponent = FormRenderProps<
	typeof reportUserSchema.entries
>["FormField"];

/** Reports the user to the staff; re-reporting the same user overwrites the previous report. */
export function ReportUserDialog(props: {
	userId: number;
	username: string;
	onClose: () => void;
}) {
	const { t } = useTranslation(["user"]);
	const prefilledMatchId = useSendouQMatchIdFromRoute();

	return (
		<SendouDialog
			heading={t("user:card.report.header", { name: props.username })}
			onClose={props.onClose}
		>
			<SendouForm
				schema={reportUserSchema}
				mutation={mutations.reportUser}
				defaultValues={{
					userId: props.userId,
					matchId: prefilledMatchId(),
				}}
				hideSubmitButtonWhen={(values) =>
					values.category === INAPPROPRIATE_NICKNAME_CATEGORY
				}
				onSuccess={() => {
					toastQueue.add(
						{ message: t("user:card.report.sent"), variant: "success" },
						{ timeout: 5000 },
					);
					props.onClose();
				}}
			>
				{({ FormField }) => (
					<>
						<FormField name="category" />
						<ReportFields FormField={FormField} />
					</>
				)}
			</SendouForm>
		</SendouDialog>
	);
}

/** Replaced by instructions when the selected category is one the staff can't act on. */
function ReportFields(props: { FormField: ReportFormFieldComponent }) {
	const { t } = useTranslation(["user"]);
	const category = useFormValue("category");

	return (
		<>
			{category() === INAPPROPRIATE_NICKNAME_CATEGORY ? (
				<InappropriateNicknameInstructions />
			) : (
				<>
					<props.FormField name="description" />
					<props.FormField name="matchId" />
					<FormMessage type="info">
						{t("user:card.report.falseReportsWarning")}
					</FormMessage>
				</>
			)}
		</>
	);
}

function InappropriateNicknameInstructions() {
	const { t } = useTranslation(["user"]);

	return (
		<FormMessage type="info">
			{t("user:card.report.nickname.explanation")}
			<ul
				class={styles.instructions}
				data-testid="nickname-report-instructions"
			>
				<li>{t("user:card.report.nickname.inGame")}</li>
				<li>{t("user:card.report.nickname.discord")}</li>
			</ul>
		</FormMessage>
	);
}

/** SendouQ match id from the current route to prefill "Match ID"; `undefined` elsewhere. */
function useSendouQMatchIdFromRoute() {
	const matches = useMatches();

	return () =>
		matches().find((match) => match.id === SENDOUQ_MATCH_ROUTE_ID)?.params.id;
}
